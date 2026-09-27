from datetime import datetime, timedelta, timezone
from threading import Lock
from time import monotonic

import stripe
from fastapi import HTTPException

from app.core.config import get_settings

_lock = Lock()
_cache = None


def _id(value):
    return value.get("id") if isinstance(value, dict) else value


def summarize(invoices, product, now):
    starts = {str(days): int((now - timedelta(days=days)).timestamp()) for days in (1, 7, 30)}
    totals = {key: {} for key in starts}
    for invoice in invoices:
        if not invoice.get("livemode") or invoice.get("status") != "paid" or invoice.get("paid_out_of_band"):
            continue
        paid_at = (invoice.get("status_transitions") or {}).get("paid_at") or 0
        if not starts["30"] <= paid_at <= int(now.timestamp()):
            continue
        subscription = invoice.get("subscription") or (invoice.get("parent") or {}).get("subscription_details")
        if not subscription:
            continue
        lines = (invoice.get("lines") or {}).get("data") or []
        products = [_id((line.get("price") or {}).get("product") or
                        ((line.get("pricing") or {}).get("price_details") or {}).get("product")) for line in lines]
        if product not in products:
            continue
        # Never attribute another product's share of a mixed invoice to this site.
        if any(item != product for item in products):
            raise HTTPException(503, "A mixed-product invoice needs reconciliation before earnings can be shown.")
        amount = invoice.get("amount_paid") or 0
        if amount <= 0:
            continue
        currency = invoice["currency"].upper()
        for key, start in starts.items():
            if paid_at >= start:
                entry = totals[key].setdefault(currency, {"currency": currency, "amountMinor": 0, "payments": 0})
                entry["amountMinor"] += amount
                entry["payments"] += 1
    return {"periods": {key: list(value.values()) for key, value in totals.items()}, "updatedAt": now.isoformat()}


def get_subscription_earnings():
    global _cache
    settings = get_settings()
    key, product = settings.stripe_live_secret_key, settings.stripe_live_premium_product_id
    if not key or not product:
        raise HTTPException(503, "Live Stripe earnings are not configured.")
    with _lock:
        if _cache and _cache[0] == product and monotonic() < _cache[1]:
            return _cache[2]
        try:
            invoices = []
            # Filter on paid_at, not created: overdue invoices can be paid much later.
            for index, invoice in enumerate(stripe.Invoice.list(status="paid", limit=100, api_key=key).auto_paging_iter()):
                if index >= 10000:
                    raise HTTPException(503, "Invoice volume requires a dedicated earnings report.")
                data = invoice.to_dict() if hasattr(invoice, "to_dict") else dict(invoice)
                if (data.get("lines") or {}).get("has_more"):
                    data["lines"] = {"data": [dict(line) for line in stripe.Invoice.list_lines(data["id"], limit=100, api_key=key).auto_paging_iter()]}
                invoices.append(data)
            result = summarize(invoices, product, datetime.now(timezone.utc))
        except stripe.StripeError as exc:
            raise HTTPException(502, "Unable to retrieve Stripe earnings. Please try again later.") from exc
        _cache = (product, monotonic() + 300, result)
        return result
