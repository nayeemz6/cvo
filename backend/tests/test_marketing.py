from copy import deepcopy
from datetime import datetime, timedelta, timezone
from threading import RLock
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException

from app.services.marketing_service import CONSENT_TEXT, CONSENT_VERSION, MarketingService, digest
from app.services.marketing_delivery import DeliveryRetry, DeliveryRejected


class Snapshot:
    def __init__(self, ref):
        self.reference = ref
        self.id = ref.path.split('/')[-1]
        self.value = deepcopy(ref.db.data.get(ref.path))
        self.exists = self.value is not None

    def to_dict(self):
        return deepcopy(self.value)


class Ref:
    def __init__(self, db, path):
        self.db, self.path = db, path

    def collection(self, name):
        return Collection(self.db, self.path + '/' + name)

    def get(self, transaction=None):
        return Snapshot(self)

    def set(self, value, merge=False):
        self.db.data[self.path] = {**(self.db.data.get(self.path, {}) if merge else {}), **deepcopy(value)}

    def update(self, value):
        self.set(value, merge=True)


class Collection:
    def __init__(self, db, path):
        self.db, self.path = db, path

    def document(self, key=None):
        return Ref(self.db, self.path + '/' + (key or str(uuid4())))


class Transaction:
    def __init__(self, db):
        self.db = db
        self.writes = []

    def set(self, ref, value, merge=False):
        self.writes.append(lambda: ref.set(value, merge))

    def update(self, ref, value):
        self.writes.append(lambda: ref.update(value))

    def create(self, ref, value):
        def apply():
            assert ref.path not in self.db.data
            ref.set(value)
        self.writes.append(apply)


class Database:
    def __init__(self):
        self.data = {}
        self.lock = RLock()

    def collection(self, path):
        return Collection(self, path)

    def transaction(self):
        return Transaction(self)


def transactional(fn):
    def run(tx):
        with tx.db.lock:
            result = fn(tx)
            for write in tx.writes:
                write()
            return result
    return run


class MarketingTests(TestCase):
    def setUp(self):
        self.db = Database()
        self.service = MarketingService(self.db)
        self.now = datetime(2026, 9, 25, tzinfo=timezone.utc)
        self.account = SimpleNamespace(email='User@example.com', disabled=False, email_verified=True)
        settings = SimpleNamespace(marketing_token_secret='secret' * 8, marketing_brevo_api_key='fake-key',
                                   marketing_webhook_secret='fake-webhook' * 4, marketing_public_url='https://cvoptimizer.com',
                                   marketing_one_click_enabled=True)
        self.patches = [patch('app.services.marketing_service.firestore.transactional', transactional),
                        patch('app.services.marketing_service.auth.get_user', return_value=self.account),
                        patch('app.services.marketing_service.get_settings', return_value=settings),
                        patch('app.services.marketing_service.now_utc', side_effect=lambda: self.now),
                        patch('app.services.marketing_service.send_message')]
        mocks = [item.start() for item in self.patches]
        self.sender = mocks[-1]
        self.addCleanup(lambda: [item.stop() for item in reversed(self.patches)])

    def choose(self, action='subscribe', source='email_signup', uid='user', operation=None):
        return self.service.choose(uid, action, source, CONSENT_VERSION, operation or str(uuid4()))

    def consent(self, uid='user'):
        return self.service.ref('', uid).get().to_dict()

    def token(self, purpose='confirm', uid='user'):
        return self.service.token(self.consent(uid)['deliveryId'], purpose)

    def confirm(self, uid='user'):
        self.service.apply_token(self.token(uid=uid), 'confirm')

    def test_existing_and_google_users_never_automatically_subscribed(self):
        for uid in ['existing', 'google']:
            self.assertEqual(self.service.status(uid)['status'], 'not_subscribed')
            self.assertFalse(self.service.status(uid)['hasChosen'])
        self.sender.assert_not_called()

    def test_unchecked_signup_records_decline(self):
        self.assertEqual(self.choose('decline')['status'], 'declined')
        self.assertTrue(self.service.status('user')['hasChosen'])
        self.sender.assert_not_called()

    def test_dismissal_is_durable_and_does_not_unsubscribe_active_users(self):
        self.choose('dismiss', 'google_prompt')
        self.assertTrue(self.service.status('user')['hasChosen'])
        self.choose()
        self.confirm()
        self.choose('dismiss')
        self.assertEqual(self.consent()['status'], 'active')

    def test_checkbox_creates_pending_and_confirmation_is_separate(self):
        self.choose()
        self.assertEqual(self.consent()['status'], 'pending')
        self.assertIsNone(self.consent()['confirmedAt'])
        self.assertEqual(self.consent()['consentText'], CONSENT_TEXT)
        self.sender.assert_called_once()
        self.confirm()
        self.assertEqual(self.consent()['status'], 'active')
        self.assertEqual(self.consent()['confirmedAt'], self.now)
        with self.assertRaises(HTTPException) as replay:
            self.confirm()
        self.assertEqual(replay.exception.status_code, 410)

    def test_expired_and_tampered_links_fail(self):
        self.choose()
        self.now += timedelta(hours=24)
        with self.assertRaises(HTTPException):
            self.confirm()
        with self.assertRaises(HTTPException):
            self.service.apply_token('a' * 64, 'confirm')
        self.assertEqual(self.consent()['status'], 'pending')

    def test_idempotent_requests_do_not_send_duplicate_emails(self):
        operation = str(uuid4())
        self.choose(operation=operation)
        self.choose(operation=operation)
        self.sender.assert_called_once()

    def test_resend_invalidates_old_token_and_is_rate_limited(self):
        self.choose()
        old = self.token()
        with self.assertRaises(HTTPException) as limited:
            self.choose('resend')
        self.assertEqual(limited.exception.status_code, 429)
        self.now += timedelta(minutes=3)
        self.choose('resend')
        with self.assertRaises(HTTPException):
            self.service.apply_token(old, 'confirm')
        self.confirm()

    def test_daily_limit_applies_to_duplicate_accounts(self):
        for uid in ['one', 'two', 'three']:
            self.choose(uid=uid)
            self.now += timedelta(minutes=3)
        with self.assertRaises(HTTPException) as limited:
            self.choose(uid='four')
        self.assertEqual(limited.exception.status_code, 429)

    def test_resubscription_requires_fresh_confirmation(self):
        self.choose()
        self.confirm()
        unsubscribe = self.token('unsubscribe')
        self.now += timedelta(seconds=1)
        self.service.apply_token(unsubscribe, 'unsubscribe')
        self.service.apply_token(unsubscribe, 'unsubscribe')
        self.assertEqual(self.consent()['status'], 'unsubscribed')
        self.now += timedelta(minutes=3)
        self.choose()
        self.assertEqual(self.consent()['status'], 'pending')
        self.confirm()
        self.assertEqual(self.consent()['status'], 'active')

    def test_pending_confirmation_cannot_undo_later_unsubscribe(self):
        self.choose(uid='one')
        self.now += timedelta(minutes=3)
        self.choose(uid='two')
        self.now += timedelta(seconds=1)
        self.choose('unsubscribe', uid='one')
        with self.assertRaises(HTTPException):
            self.confirm(uid='two')

    def test_bounces_and_complaints_cannot_be_overridden(self):
        for event in ['hard_bounce', 'soft_bounce', 'complaint', 'blocked']:
            with self.subTest(event=event):
                self.service.suppress('user@example.com', event, str(uuid4()))
                self.choose('unsubscribe')
                self.assertEqual(self.service.status('user')['status'], 'suppressed')
                with self.assertRaises(HTTPException):
                    self.choose()

    def test_send_time_check_and_essential_preferences_unchanged(self):
        self.choose()
        self.confirm()
        self.service.ref('', 'user').update({'status': 'unsubscribed'})
        with self.assertRaises(HTTPException):
            self.service.queue_campaign('user', 'weekly-1', 'CV tips', 'Your tips')
        self.assertFalse(any(key.startswith('users/') for key in self.db.data))

    def test_delivery_retries_use_same_key_and_stop_before_provider_ttl(self):
        self.sender.side_effect = DeliveryRetry()
        self.choose()
        delivery = self.consent()['deliveryId']
        self.now += timedelta(seconds=61)
        self.service.deliver(delivery)
        self.assertEqual(self.sender.call_args_list[0].args, self.sender.call_args_list[1].args)
        self.now += timedelta(minutes=11)
        self.service.deliver(delivery)
        self.assertEqual(self.sender.call_count, 2)
        self.assertEqual(self.service.ref('_outbox', delivery).get().to_dict()['state'], 'uncertain')

    def test_crash_lease_and_concurrent_claim_do_not_duplicate(self):
        self.choose()
        delivery = self.consent()['deliveryId']
        self.service.ref('_outbox', delivery).update({'state': 'sending', 'nextAttemptAt': self.now + timedelta(seconds=60)})
        self.service.deliver(delivery)
        self.sender.assert_called_once()

    def test_rejected_delivery_does_not_activate(self):
        self.sender.side_effect = DeliveryRejected()
        self.choose()
        self.assertEqual(self.consent()['status'], 'pending')
        self.assertEqual(self.service.status('user')['deliveryStatus'], 'failed')

    def test_account_email_change_invalidates_confirmation(self):
        self.choose()
        self.account.email = 'new@example.com'
        with self.assertRaises(HTTPException):
            self.confirm()

    def test_campaign_cannot_use_csv_or_client_profile_as_consent(self):
        self.db.collection('users').document('user').set({'isPremium': True, 'marketingConsent': True, 'emailVerified': True})
        with self.assertRaises(HTTPException):
            self.service.queue_campaign('user', 'weekly-1', 'CV tips', 'Tips')
        self.sender.assert_not_called()

    def test_campaign_is_deduplicated_and_always_has_unsubscribe(self):
        self.choose()
        self.confirm()
        self.service.queue_campaign('user', 'weekly-1', 'CV tips', 'Tips')
        self.service.queue_campaign('user', 'weekly-1', 'CV tips', 'Tips')
        self.assertEqual(self.sender.call_count, 2)
        self.assertIn('/email/unsubscribe#token=', self.sender.call_args.args[6])
        self.assertIn('/api/marketing/one-click/', self.sender.call_args.args[7])

    def test_tokens_are_hashed_and_history_is_append_only(self):
        self.choose()
        token = self.token()
        self.assertTrue(self.service.ref('_tokens', digest(token)).get().exists)
        self.assertNotIn(token, str(self.db.data))
        self.confirm()
        self.choose('unsubscribe')
        events = [value['event'] for key, value in self.db.data.items() if '/audit/' in key]
        self.assertEqual(events, ['subscribe', 'confirm', 'unsubscribe'])

    def test_queued_campaign_is_cancelled_after_unsubscribe_or_bounce(self):
        self.choose()
        self.confirm()
        for event in ['unsubscribe', 'complaint']:
            with self.subTest(event=event):
                self.service.ref('_suppressions', digest('user@example.com')).set({'blocked': False})
                self.service.ref('', 'user').update({'status': 'active'})
                with patch.object(self.service, 'deliver'):
                    result = self.service.queue_campaign('user', event, 'CV tips', 'Tips')
                if event == 'unsubscribe':
                    self.choose('unsubscribe')
                else:
                    self.service.suppress('user@example.com', 'complaint', 'complaint-id')
                before = self.sender.call_count
                self.service.deliver(result['deliveryId'])
                self.assertEqual(self.sender.call_count, before)
                self.assertEqual(self.service.ref('_outbox', result['deliveryId']).get().to_dict()['state'], 'cancelled')

    def test_simultaneous_confirmation_only_commits_once(self):
        from concurrent.futures import ThreadPoolExecutor
        self.choose()
        token = self.token()

        def attempt():
            try:
                self.service.apply_token(token, 'confirm')
                return 200
            except HTTPException as error:
                return error.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: attempt(), range(2)))
        self.assertEqual(sorted(results), [200, 410])

    def test_retry_worker_is_bounded_and_processes_oldest_due_first(self):
        from unittest.mock import MagicMock
        db = MagicMock()
        query = db.collection.return_value.where.return_value.order_by.return_value.limit.return_value
        query.stream.return_value = [SimpleNamespace(id='oldest')]
        svc = MarketingService(db)
        with patch.object(svc, 'deliver') as deliver:
            self.assertEqual(svc.retry_outbox(), {'processed': 1})
            deliver.assert_called_once_with('oldest')
        db.collection.return_value.where.assert_called_once_with('nextAttemptAt', '<=', self.now)
        db.collection.return_value.where.return_value.order_by.assert_called_once_with('nextAttemptAt')
        db.collection.return_value.where.return_value.order_by.return_value.limit.assert_called_once_with(5)
