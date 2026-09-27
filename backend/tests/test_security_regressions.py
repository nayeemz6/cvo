from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from starlette.requests import Request
from google.api_core.exceptions import AlreadyExists

from app.core.client_access import is_website_request
from app.core.security import verify_token
from app.core.authz import is_admin_uid
from app.schemas.email_schema import NotificationDispatchRequest
from app.services.self_notification_service import dispatch_self_notification


def request(headers=None):
    return Request({"type": "http", "headers": [(k.encode(), v.encode()) for k, v in (headers or {}).items()]})


class WebsiteAccessTests(TestCase):
    @patch("app.core.client_access.get_settings")
    def test_only_trusted_proxy_can_bypass_points(self, settings):
        settings.return_value.web_proxy_secret = "test-secret"
        self.assertTrue(is_website_request(request({"x-cvo-web-secret": "test-secret"})))
        self.assertFalse(is_website_request(request({"x-client-platform": "android"})))
        self.assertFalse(is_website_request(request({"origin": "https://cvoptimizer.com"})))
        for headers in [{"x-client-platform": "web"}, {"x-cvo-web-secret": "wrong"}]:
            with self.assertRaises(HTTPException) as error:
                is_website_request(request(headers))
            self.assertEqual(error.exception.status_code, 403)
        settings.return_value.web_proxy_secret = None
        with self.assertRaises(HTTPException):
            is_website_request(request({"x-cvo-web-secret": "test-secret"}))


class AccountAccessTests(TestCase):
    @patch("app.core.security.get_firestore")
    @patch("app.core.security.auth.verify_id_token", return_value={"uid": "user"})
    @patch("app.core.security.init_firebase")
    @patch("app.core.security.get_settings")
    def test_suspended_user_rejected_and_active_legacy_users_allowed(self, settings, _init, _verify, db):
        settings.return_value.auth_disabled = False
        snapshot = db.return_value.collection.return_value.document.return_value.get.return_value
        snapshot.to_dict.return_value = {"active": False}
        with self.assertRaises(HTTPException) as error:
            verify_token(request(), "Bearer test")
        self.assertEqual(error.exception.status_code, 403)
        for profile in [{"active": True}, {}]:
            snapshot.to_dict.return_value = profile
            self.assertEqual(verify_token(request(), "Bearer test")["uid"], "user")

    @patch("app.core.authz.get_settings")
    @patch("app.core.authz.auth.get_user")
    def test_admin_requires_auth_claim_or_verified_owner(self, get_user, settings):
        settings.return_value.owner_admin_emails = "owner@example.com"
        account = SimpleNamespace(custom_claims={}, disabled=False, email="user@example.com", email_verified=True)
        get_user.return_value = account
        self.assertFalse(is_admin_uid("user"))
        account.custom_claims = {"admin": True}
        self.assertTrue(is_admin_uid("user"))
        account.custom_claims = {}
        account.email = "owner@example.com"
        self.assertTrue(is_admin_uid("user"))
        account.email_verified = False
        self.assertFalse(is_admin_uid("user"))


class NotificationTests(TestCase):
    def payload(self, **values):
        return NotificationDispatchRequest(**{
            "userId": "user", "email": "attacker@example.com", "type": "signup_welcome",
            "title": "Injected subject", "message": "Injected message",
            "preferences": {"emailEnabled": True}, "metadata": {"ctaUrl": "https://evil.example"}, **values,
        })

    @patch("app.services.self_notification_service.get_firestore")
    @patch("app.services.self_notification_service.auth.get_user")
    def test_recipient_and_message_are_server_owned_and_repeats_skipped(self, get_user, db):
        get_user.return_value.email = "real@example.com"
        db.return_value.collection.return_value.document.return_value.get.return_value.to_dict.return_value = {}
        service = MagicMock()
        dispatch_self_notification(self.payload(), "user", service)
        safe = service.dispatch_notification.call_args.args[0]
        self.assertEqual(safe.email, "real@example.com")
        self.assertEqual(safe.title, "Welcome to CVOPTIMIZER")
        self.assertEqual(safe.metadata, {})
        delivery = db.return_value.collection.return_value.document.return_value.collection.return_value.document.return_value
        delivery.create.side_effect = AlreadyExists("already sent")
        result = dispatch_self_notification(self.payload(), "user", service)
        self.assertTrue(result.data.skipped)
        self.assertEqual(service.dispatch_notification.call_count, 1)

    def test_other_users_and_privileged_events_rejected(self):
        for payload in [self.payload(userId="other"), self.payload(type="account_suspended")]:
            with self.assertRaises(HTTPException):
                dispatch_self_notification(payload, "user", MagicMock())

    def test_verification_and_billing_are_not_duplicated(self):
        service = MagicMock()
        for event in ["email_verification", "premium_started", "premium_cancelled"]:
            result = dispatch_self_notification(self.payload(type=event), "user", service)
            self.assertTrue(result.data.skipped)
        service.dispatch_notification.assert_not_called()
