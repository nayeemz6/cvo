from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch, MagicMock
import stripe

from fastapi import HTTPException

from app.schemas.premium_schema import PremiumSettings
from app.services.stripe_billing_service import StripeBillingService


class StripeModeTests(TestCase):
    def test_incomplete_checkout_does_not_change_access(self):
        self.service._resolve_uid_for_subscription = lambda _: "uid"
        self.service._apply_subscription_to_user = MagicMock()
        self.service._cancel_user_subscription = MagicMock()
        for status in ("incomplete", "incomplete_expired"):
            subscription = stripe.StripeObject.construct_from({"id": "sub_1", "status": status}, None)
            self.service._handle_subscription_event(subscription)
        self.service._apply_subscription_to_user.assert_not_called()
        self.service._cancel_user_subscription.assert_not_called()
        self.assertEqual(self.service._map_status("incomplete"), "cancelled")

    def test_active_subscription_reads_real_stripe_items_and_expiry(self):
        self.service._resolve_uid_for_subscription = lambda _: "uid"
        self.service._apply_subscription_to_user = MagicMock()
        subscription = stripe.StripeObject.construct_from({
            "id": "sub_paid", "status": "active", "livemode": True, "customer": "cus_1",
            "items": {"data": [{"price": {"id": "price_week", "recurring": {"interval": "week"}},
                                 "current_period_end": 1900000000}]},
        }, None)
        self.service._handle_subscription_event(subscription)
        values = self.service._apply_subscription_to_user.call_args.kwargs
        self.assertEqual(values["interval"], "weekly")
        self.assertEqual(values["price_id"], "price_week")
        self.assertEqual(values["current_period_end"], 1900000000)

    def setUp(self) -> None:
        self.service = StripeBillingService.__new__(StripeBillingService)
        self.settings = SimpleNamespace(
            stripe_test_secret_key="sk_test_example",
            stripe_live_secret_key="sk_live_example",
            stripe_test_premium_product_id="prod_test",
            stripe_live_premium_product_id="prod_live",
            stripe_test_webhook_secret="whsec_test",
            stripe_live_webhook_secret="whsec_live",
        )

    def test_premium_settings_default_to_live_mode(self) -> None:
        self.assertEqual(PremiumSettings().stripeMode, "live")
        self.assertEqual(PremiumSettings(stripeMode="test").stripeMode, "test")

    @patch("app.services.stripe_billing_service.get_settings")
    def test_mode_specific_credentials_and_products(self, mocked_settings) -> None:
        mocked_settings.return_value = self.settings

        self.assertEqual(self.service._stripe_api_key("test"), "sk_test_example")
        self.assertEqual(self.service._stripe_api_key("live"), "sk_live_example")
        self.assertEqual(self.service._stripe_product_id("test"), "prod_test")
        self.assertEqual(self.service._stripe_product_id("live"), "prod_live")
        self.assertEqual(self.service._webhook_secrets(), ["whsec_test", "whsec_live"])

    @patch("app.services.stripe_billing_service.get_settings")
    def test_missing_mode_key_fails_closed(self, mocked_settings) -> None:
        self.settings.stripe_test_secret_key = None
        mocked_settings.return_value = self.settings

        with self.assertRaises(HTTPException) as error:
            self.service._stripe_api_key("test")

        self.assertEqual(error.exception.status_code, 503)

    def test_mode_is_derived_from_stripe_livemode(self) -> None:
        self.assertEqual(self.service._stripe_mode_from_object({"livemode": False}), "test")
        self.assertEqual(self.service._stripe_mode_from_object({"livemode": True}), "live")
