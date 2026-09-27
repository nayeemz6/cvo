from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

from app.api.routes_marketing import router, service, require_worker
from app.core.authz import require_admin
from app.core.security import verify_token, rate_limit


class MarketingRouteTests(TestCase):
    def setUp(self):
        self.svc = MagicMock()
        self.svc.apply_token.return_value = {"status": "active"}
        self.svc.choose.return_value = {"status": "pending"}
        app = FastAPI()
        app.include_router(router, prefix='/api/marketing')
        app.dependency_overrides[service] = lambda: self.svc
        app.dependency_overrides[rate_limit] = lambda: None

        def user(authorization: str = Header(default='')):
            if authorization != 'Bearer user':
                raise HTTPException(401)
            return {'uid': 'authenticated-user'}

        def admin():
            raise HTTPException(403)

        app.dependency_overrides[verify_token] = user
        app.dependency_overrides[require_admin] = admin
        self.client = TestClient(app)

    def test_public_get_never_mutates_preferences(self):
        for action in ['confirm', 'unsubscribe']:
            self.assertEqual(self.client.get('/api/marketing/' + action).status_code, 405)
        self.svc.apply_token.assert_not_called()

    def test_confirmation_and_unsubscribe_post_work_without_login(self):
        for action in ['confirm', 'unsubscribe']:
            response = self.client.post('/api/marketing/' + action, json={'token': 'a' * 64})
            self.assertEqual(response.status_code, 200)
        self.assertEqual(self.svc.apply_token.call_count, 2)

    def test_preferences_require_auth_and_reject_fabricated_status(self):
        self.assertEqual(self.client.get('/api/marketing/preferences').status_code, 401)
        response = self.client.post('/api/marketing/preferences', headers={'Authorization': 'Bearer user'},
                                    json={'action': 'subscribe', 'source': 'email_signup', 'consentVersion': '2026-09-25',
                                          'operationId': 'ddbd94a0-e60d-4337-9e59-7e52f65d84a0', 'status': 'active'})
        self.assertEqual(response.status_code, 422)
        self.svc.choose.assert_not_called()

    def test_campaign_and_retry_require_admin(self):
        for route in ['campaign-delivery', 'retry']:
            self.assertEqual(self.client.post('/api/marketing/' + route, json={}).status_code, 403)

    def test_webhook_authentication_and_complaint_mapping(self):
        with patch('app.api.routes_marketing.get_settings', return_value=SimpleNamespace(marketing_webhook_secret='test-secret')):
            event = {'email': 'user@example.com', 'event': 'spam', 'id': 42}
            self.assertEqual(self.client.post('/api/marketing/webhook', json=event).status_code, 401)
            self.assertEqual(self.client.post('/api/marketing/webhook', json=event,
                                              headers={'x-marketing-webhook-secret': 'test-secret'}).status_code, 200)
            self.svc.suppress.assert_called_once_with('user@example.com', 'complaint', '42:spam:user@example.com')

    def test_worker_requires_exact_service_identity_and_audience(self):
        settings = SimpleNamespace(marketing_worker_audience='https://worker.test', marketing_worker_service_account='worker@test.iam.gserviceaccount.com')
        with patch('app.api.routes_marketing.get_settings', return_value=settings), patch('app.api.routes_marketing.id_token.verify_oauth2_token') as verify:
            verify.return_value = {'email': 'attacker@test', 'email_verified': True}
            with self.assertRaises(HTTPException):
                require_worker('Bearer fake')
            verify.return_value = {'email': settings.marketing_worker_service_account, 'email_verified': True}
            require_worker('Bearer fake')
            self.assertEqual(verify.call_args.args[2], settings.marketing_worker_audience)
