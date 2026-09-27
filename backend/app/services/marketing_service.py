from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from urllib.parse import urlsplit
from time import monotonic

from fastapi import HTTPException
from firebase_admin import auth, firestore

from app.core.config import get_settings
from app.core.firebase import get_firestore
from app.services.marketing_delivery import DeliveryRejected, DeliveryRetry, send_message

CONSENT_VERSION = "2026-09-25"
CONSENT_TEXT = "Send me weekly CV tips, product updates, and offers from CVOPTIMIZER. I can unsubscribe anytime."
SOURCES = {"email_signup", "google_prompt", "account_prompt", "account_settings"}


def now_utc():
    return datetime.now(timezone.utc)


def digest(value: str):
    return hashlib.sha256(value.encode()).hexdigest()


def normalize_email(email: str):
    return email.strip().lower()


class MarketingService:
    def __init__(self, db=None):
        self.db = db or get_firestore()

    def ref(self, collection, key):
        return self.db.collection("server_marketing" + collection).document(key)

    def account(self, uid):
        account = auth.get_user(uid)
        if account.disabled or not account.email:
            raise HTTPException(403, "An active account with an email address is required.")
        return normalize_email(account.email)

    def token(self, delivery_id, purpose):
        secret = get_settings().marketing_token_secret or ""
        if len(secret) < 32:
            raise HTTPException(503, "Email preferences are temporarily unavailable.")
        return hmac.new(secret.encode(), f"{purpose}:{delivery_id}".encode(), hashlib.sha256).hexdigest()

    def ready(self):
        settings = get_settings()
        if not settings.marketing_brevo_api_key or len(settings.marketing_webhook_secret or "") < 32:
            raise HTTPException(503, "Marketing email delivery is not configured yet.")
        origin = urlsplit(settings.marketing_public_url)
        if origin.scheme != "https" or not origin.netloc or origin.username or origin.password or origin.path not in {"", "/"} or origin.query or origin.fragment:
            raise HTTPException(503, "A secure email link origin is required.")
        self.token("configuration-check", "confirm")

    def audit(self, tx, uid, data, event, source, at):
        tx.create(self.ref("", uid).collection("audit").document(), {
            "uid": uid, "email": data.get("email"), "status": data["status"],
            "event": event, "source": source, "at": at,
            "consentVersion": data.get("consentVersion"), "consentText": data.get("consentText"),
        })

    def status(self, uid):
        email = self.account(uid)
        data = self.ref("", uid).get().to_dict() or {}
        suppressed = self.ref("_suppressions", digest(email)).get().to_dict() or {}
        state = data.get("status", "not_subscribed")
        if suppressed.get("blocked") and suppressed.get("reason") != "unsubscribed":
            state = "suppressed"
        elif data.get("email") != email and state in {"pending", "active"}:
            state = "email_changed"
        elif state == "active" and not self.eligible(data, suppressed, email):
            state = "unsubscribed"
        elif state == "pending" and suppressed.get("lastUnsubscribedAt") and data["requestedAt"] <= suppressed["lastUnsubscribedAt"]:
            state = "unsubscribed"
        result = {"status": state, "hasChosen": bool(data.get("choiceAt")),
                  "email": email, "consentText": CONSENT_TEXT, "consentVersion": CONSENT_VERSION}
        for key in ("requestedAt", "confirmedAt", "unsubscribedAt"):
            result[key] = data.get(key)
        if data.get("deliveryId"):
            delivery = self.ref("_outbox", data["deliveryId"]).get().to_dict() or {}
            result["deliveryStatus"] = delivery.get("state")
        return result

    def choose(self, uid, action, source, version, operation_id, deliver_now=True):
        email = self.account(uid)
        if source not in SOURCES:
            raise HTTPException(422, "Invalid preference source.")
        if action in {"subscribe", "resend"}:
            if version != CONSENT_VERSION:
                raise HTTPException(409, "Please refresh the page to review the current consent wording.")
            self.ready()
        at = now_utc()
        ref = self.ref("", uid)
        operation = ref.collection("operations").document(operation_id)
        suppression = self.ref("_suppressions", digest(email))
        limit = self.ref("_limits", digest(email))
        delivery_id = str(uuid4())
        confirmation = self.token(delivery_id, "confirm") if action in {"subscribe", "resend"} else None
        unsubscribe = self.token(delivery_id, "unsubscribe") if confirmation else None

        @firestore.transactional
        def change(tx):
            old = ref.get(transaction=tx).to_dict() or {}
            op = operation.get(transaction=tx).to_dict()
            blocked = suppression.get(transaction=tx).to_dict() or {}
            rate = limit.get(transaction=tx).to_dict() or {}
            if op:
                return op.get("deliveryId")
            data = {"requestedAt": None, "confirmedAt": None, "unsubscribedAt": None,
                    "consentText": CONSENT_TEXT, "consentVersion": CONSENT_VERSION,
                    "source": source, **old, "uid": uid, "email": email, "choiceAt": old.get("choiceAt") or at}
            queued = None
            if action in {"dismiss", "decline"}:
                if old.get("choiceAt"):
                    return None
                data["status"] = "dismissed" if action == "dismiss" else "declined"
            elif action == "unsubscribe":
                if old.get("status") == "unsubscribed":
                    return None
                data.update(status="unsubscribed", unsubscribedAt=at)
                # Suppression is address-wide, including duplicate accounts.
                reason = blocked.get("reason") if blocked.get("blocked") and blocked.get("reason") != "unsubscribed" else "unsubscribed"
                tx.set(suppression, {"blocked": True, "reason": reason, "at": at, "lastUnsubscribedAt": at}, merge=True)
            else:
                if blocked.get("blocked") and blocked.get("reason") != "unsubscribed":
                    raise HTTPException(409, "Marketing is disabled for this address. Please contact support.")
                if old.get("status") == "active" and old.get("email") == email and not blocked.get("blocked"):
                    return None
                if action == "resend" and (old.get("status") != "pending" or old.get("email") != email):
                    raise HTTPException(409, "Please make a new subscription request.")
                requests = [value for value in rate.get("requests", []) if value > at - timedelta(days=1)]
                uid_requests = [value for value in old.get("requests", []) if value > at - timedelta(days=1)]
                if len(requests) >= 3 or len(uid_requests) >= 3 or (requests and requests[-1] > at - timedelta(minutes=2)):
                    raise HTTPException(429, "Please wait before requesting another email. Maximum three per day.")
                data.update(status="pending", requestedAt=at, confirmedAt=None,
                            consentText=CONSENT_TEXT, consentVersion=CONSENT_VERSION,
                            source=source, deliveryId=delivery_id, requests=uid_requests + [at])
                tx.set(limit, {"requests": requests + [at]})
                for purpose, token, expiry in (("confirm", confirmation, at + timedelta(hours=24)),
                                                ("unsubscribe", unsubscribe, None)):
                    tx.create(self.ref("_tokens", digest(token)), {
                        "uid": uid, "email": email, "purpose": purpose, "deliveryId": delivery_id,
                        "expiresAt": expiry, "createdAt": at, "usedAt": None,
                    })
                tx.create(self.ref("_outbox", delivery_id), {
                    "uid": uid, "email": email, "kind": "confirmation", "state": "queued",
                    "createdAt": at, "nextAttemptAt": at, "attempts": 0,
                })
                queued = delivery_id
            data["updatedAt"] = at
            tx.set(ref, data)
            tx.create(operation, {"at": at, "deliveryId": queued})
            self.audit(tx, uid, data, action, source, at)
            return queued

        delivery = change(self.db.transaction())
        if delivery and deliver_now:
            self.deliver(delivery)
        result = self.status(uid)
        if delivery:
            result["deliveryId"] = delivery
        return result

    def apply_token(self, token, purpose):
        token_ref = self.ref("_tokens", digest(token))
        preliminary = token_ref.get().to_dict() or {}
        if not preliminary or preliminary.get("purpose") != purpose:
            raise HTTPException(400, "This email link is invalid.")
        uid = preliminary["uid"]
        email = preliminary["email"]
        if purpose == "confirm" and self.account(uid) != email:
            raise HTTPException(409, "Your email address changed. Request a new confirmation.")
        ref = self.ref("", uid)
        suppression = self.ref("_suppressions", digest(email))
        at = now_utc()

        @firestore.transactional
        def apply(tx):
            capability = token_ref.get(transaction=tx).to_dict() or {}
            data = ref.get(transaction=tx).to_dict() or {}
            blocked = suppression.get(transaction=tx).to_dict() or {}
            if purpose == "confirm":
                if capability.get("usedAt") or capability.get("expiresAt", at) <= at:
                    raise HTTPException(410, "This confirmation link has expired or has already been used.")
                if data.get("status") != "pending" or data.get("deliveryId") != capability["deliveryId"] or data.get("email") != email:
                    raise HTTPException(410, "This confirmation link is no longer valid.")
                if blocked.get("blocked") and blocked.get("reason") != "unsubscribed":
                    raise HTTPException(409, "Marketing is disabled for this email address.")
                if blocked.get("lastUnsubscribedAt") and data["requestedAt"] <= blocked["lastUnsubscribedAt"]:
                    raise HTTPException(410, "Please request fresh confirmation after unsubscribing.")
                data.update(status="active", confirmedAt=at, updatedAt=at)
                tx.update(token_ref, {"usedAt": at})
                tx.set(suppression, {"blocked": False, "reason": None, "at": at}, merge=True)
            else:
                # Repeated clicks are safe; an old link only suppresses its original address.
                if blocked.get("blocked") and blocked.get("reason") != "unsubscribed":
                    return
                if data.get("email") == email:
                    if data.get("status") == "unsubscribed" and blocked.get("blocked"):
                        return
                    data.update(status="unsubscribed", unsubscribedAt=at, updatedAt=at)
                tx.set(suppression, {"blocked": True, "reason": "unsubscribed", "at": at, "lastUnsubscribedAt": at}, merge=True)
            if data and data.get("email") == email:
                tx.set(ref, data)
                self.audit(tx, uid, data, purpose, "email_link", at)

        apply(self.db.transaction())
        return {"status": "active" if purpose == "confirm" else "unsubscribed"}

    def suppress(self, email, event, event_id):
        email = normalize_email(email)
        ref = self.ref("_suppressions", digest(email))
        audit = ref.collection("audit").document(digest(event_id))
        at = now_utc()

        @firestore.transactional
        def apply(tx):
            previous = ref.get(transaction=tx).to_dict() or {}
            if audit.get(transaction=tx).exists:
                return
            # Unsubscribe events must never clear a bounce/complaint suppression.
            reason = previous.get("reason") if previous.get("reason") in {"hard_bounce", "complaint", "soft_bounce", "invalid", "blocked"} else event
            patch = {"blocked": True, "reason": reason, "at": at}
            if event == "unsubscribed":
                patch["lastUnsubscribedAt"] = at
            tx.set(ref, patch, merge=True)
            tx.create(audit, {"event": event, "at": at, "source": "brevo_webhook"})

        apply(self.db.transaction())

    def queue_campaign(self, uid, campaign_id, subject, text):
        self.ready()
        email = self.account(uid)
        # Stable per-campaign/per-address key prevents duplicate-account double sends.
        delivery_id = digest(f"campaign:{campaign_id}:{email}")
        ref = self.ref("_outbox", delivery_id)
        at = now_utc()
        unsubscribe = self.token(delivery_id, "unsubscribe")

        @firestore.transactional
        def queue(tx):
            existing = ref.get(transaction=tx).to_dict()
            consent = self.ref("", uid).get(transaction=tx).to_dict() or {}
            suppression = self.ref("_suppressions", digest(email)).get(transaction=tx).to_dict() or {}
            if existing:
                return
            if not self.eligible(consent, suppression, email):
                raise HTTPException(409, "This recipient has no active marketing consent.")
            tx.create(self.ref("_tokens", digest(unsubscribe)), {
                "uid": uid, "email": email, "purpose": "unsubscribe", "createdAt": at, "expiresAt": None,
            })
            tx.create(ref, {"uid": uid, "email": email, "kind": "marketing", "state": "queued",
                            "subject": subject, "text": text, "createdAt": at, "nextAttemptAt": at,
                            "attempts": 0, "consentGeneration": consent["deliveryId"]})

        queue(self.db.transaction())
        self.deliver(delivery_id)
        return {"deliveryId": delivery_id, "state": (ref.get().to_dict() or {}).get("state")}

    @staticmethod
    def eligible(consent, suppression, email):
        return (consent.get("status") == "active" and bool(consent.get("confirmedAt")) and
                consent.get("email") == email and not suppression.get("blocked") and
                (not suppression.get("lastUnsubscribedAt") or consent["confirmedAt"] > suppression["lastUnsubscribedAt"]))

    def deliver(self, delivery_id):
        self.ready()
        ref = self.ref("_outbox", delivery_id)
        at = now_utc()

        def finish(state, **fields):
            ref.update({"state": state, "nextAttemptAt": firestore.DELETE_FIELD, **fields})

        @firestore.transactional
        def claim(tx):
            item = ref.get(transaction=tx).to_dict() or {}
            if item.get("state") not in {"queued", "retry", "sending"} or item.get("nextAttemptAt", at) > at:
                return None
            # Brevo's deduplication lasts 15 minutes. Stop BEFORE it can expire.
            if item.get("firstAttemptAt") and at - item["firstAttemptAt"] > timedelta(minutes=10):
                tx.update(ref, {"state": "uncertain", "nextAttemptAt": firestore.DELETE_FIELD})
                return None
            tx.update(ref, {"state": "sending", "firstAttemptAt": item.get("firstAttemptAt") or at,
                            "nextAttemptAt": at + timedelta(seconds=60), "attempts": item.get("attempts", 0) + 1})
            return item

        item = claim(self.db.transaction())
        if not item:
            return
        try:
            try:
                email = self.account(item["uid"])
            except (auth.UserNotFoundError, HTTPException):
                finish("cancelled")
                return
            # Re-read at send time, not just when a campaign is queued.
            consent = self.ref("", item["uid"]).get().to_dict() or {}
            suppression = self.ref("_suppressions", digest(email)).get().to_dict() or {}
            valid = email == item["email"]
            if item["kind"] == "marketing":
                valid = valid and self.eligible(consent, suppression, email) and consent.get("deliveryId") == item["consentGeneration"]
            else:
                valid = valid and consent.get("status") == "pending" and consent.get("deliveryId") == delivery_id
                valid = valid and (not suppression.get("blocked") or suppression.get("reason") == "unsubscribed")
                valid = valid and at - item["createdAt"] < timedelta(hours=24)
            if not valid:
                finish("cancelled")
                return
            settings = get_settings()
            origin = settings.marketing_public_url.rstrip("/")
            unsub_token = self.token(delivery_id, "unsubscribe")
            unsub_url = f"{origin}/email/unsubscribe#token={unsub_token}"
            confirm_url = f"{origin}/email/confirm#token={self.token(delivery_id, 'confirm')}"
            confirmation = item["kind"] == "confirmation"
            send_message(delivery_id, email,
                         "Confirm your CVOPTIMIZER email subscription" if confirmation else item["subject"],
                         f"You requested: {CONSENT_TEXT}\nPlease confirm within 24 hours. If this wasn't you, ignore this email." if confirmation else item["text"],
                         confirm_url if confirmation else origin,
                         "Confirm email subscription" if confirmation else "Visit CVOPTIMIZER", unsub_url,
                         f"{origin}/api/marketing/one-click/{unsub_token}" if settings.marketing_one_click_enabled else None)
            finish("sent", sentAt=now_utc())
        except DeliveryRejected:
            finish("failed")
        except DeliveryRetry:
            ref.update({"state": "retry"})
        # Unexpected failures leave the lease in place for the worker; never log tokens.

    def retry_outbox(self):
        processed = 0
        # One indexed field is sufficient: terminal deliveries remove their due date.
        # Bound the batch and stop taking new work before the scheduler deadline.
        deadline = monotonic() + 80
        due = self.db.collection("server_marketing_outbox").where("nextAttemptAt", "<=", now_utc()).order_by("nextAttemptAt").limit(5)
        for snapshot in due.stream():
            if monotonic() >= deadline:
                break
            self.deliver(snapshot.id)
            processed += 1
        return {"processed": processed}
