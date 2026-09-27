from datetime import datetime, timezone
from unittest import TestCase

from fastapi import HTTPException
from app.services.subscription_earnings import summarize


class EarningsTests(TestCase):
    def test_paid_date_scope_and_currency(self):
        now = datetime.now(timezone.utc)
        invoice = {"livemode": True, "status": "paid", "subscription": "sub_1",
                   "status_transitions": {"paid_at": int(now.timestamp())},
                   "created": 1, "amount_paid": 395, "currency": "gbp",
                   "lines": {"data": [{"pricing": {"price_details": {"product": "cvo"}}}]}}
        result = summarize([invoice, {**invoice, "livemode": False},
                            {**invoice, "status": "open"}, {**invoice, "paid_out_of_band": True},
                            {**invoice, "lines": {"data": [{"price": {"product": "pdf"}}]}},
                            {**invoice, "currency": "usd"}], "cvo", now)
        self.assertEqual(result["periods"]["1"], [
            {"currency": "GBP", "amountMinor": 395, "payments": 1},
            {"currency": "USD", "amountMinor": 395, "payments": 1}])

    def test_mixed_invoice_is_not_overcounted(self):
        now = datetime.now(timezone.utc)
        with self.assertRaises(HTTPException):
            summarize([{"livemode": True, "status": "paid", "subscription": "sub",
                        "status_transitions": {"paid_at": int(now.timestamp())},
                        "lines": {"data": [{"price": {"product": "cvo"}}, {"price": {"product": "pdf"}}]}}], "cvo", now)
