"""Brevo transport for consent emails and consent-gated marketing only."""
from html import escape

import httpx

from app.core.config import get_settings


class DeliveryRetry(Exception):
    pass


class DeliveryRejected(Exception):
    pass


def send_message(delivery_id: str, email: str, subject: str, text: str, action_url: str,
                 action_label: str, unsubscribe_url: str, one_click_url: str | None):
    settings = get_settings()
    headers = {"idempotencyKey": delivery_id}
    if one_click_url:
        headers.update({"List-Unsubscribe": f"<{one_click_url}>",
                        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"})
    html = ("<!doctype html><html><body style='font-family:sans-serif;color:#17251c'>"
            "<main style='max-width:600px;margin:auto;padding:24px'>"
            f"<h1 style='color:#087b3b'>CVOPTIMIZER</h1><h2>{escape(subject)}</h2>"
            f"<p style='white-space:pre-line'>{escape(text)}</p>"
            f"<p><a href='{escape(action_url, quote=True)}'>{escape(action_label)}</a></p>"
            f"<p><a href='{escape(unsubscribe_url, quote=True)}'>Unsubscribe from marketing emails</a></p>"
            "<p>CV tips, updates and offers approximately once a week. "
            "Account and billing emails are separate.</p></main></body></html>")
    payload = {"sender": {"name": "CVOPTIMIZER", "email": settings.marketing_from_email},
               "to": [{"email": email}], "subject": subject, "headers": headers,
               "tags": ["cvoptimizer-marketing"], "htmlContent": html,
               "textContent": f"{text}\n\n{action_label}: {action_url}\n\nUnsubscribe: {unsubscribe_url}"}
    try:
        # Do not log request/response bodies: they contain single-use capabilities.
        response = httpx.post("https://api.brevo.com/v3/smtp/email", json=payload,
                              headers={"api-key": settings.marketing_brevo_api_key}, timeout=20)
    except httpx.TransportError:
        raise DeliveryRetry() from None
    if response.status_code in (200, 201, 202):
        return
    try:
        error = response.json()
    except ValueError:
        error = {}
    if error.get("code") == "duplicate_parameter" and "idempotency" in str(error.get("message", "")).lower():
        return
    if response.status_code == 429 or response.status_code >= 500:
        raise DeliveryRetry()
    raise DeliveryRejected()
