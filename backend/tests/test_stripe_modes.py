from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException

from app.schemas.premium_schema import PremiumSettings
from app.services.stripe_billing_service import StripeBillingService


class StripeModeTests(TestCase):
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
