from __future__ import annotations

import logging
from typing import Iterable, Literal

import stripe
from fastapi import HTTPException
from firebase_admin import auth as firebase_auth

from app.core.config import get_settings
from app.core.firebase import get_firestore
from app.schemas.account_schema import DeleteAccountEnvelope
from app.services.email_service import EmailService


logger = logging.getLogger(__name__)


class AccountService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._users = self._db.collection("users")
        self._email = EmailService()

    def _delete_stream(self, snapshots: Iterable) -> None:
        for snapshot in snapshots:
            try:
                snapshot.reference.delete()
            except Exception as exc:
                logger.warning("Failed to delete snapshot %s: %s", getattr(snapshot, "id", "<unknown>"), exc)

    def _stripe_api_key(self, mode: Literal["test", "live"]) -> str | None:
        settings = get_settings()
        return settings.stripe_test_secret_key if mode == "test" else settings.stripe_live_secret_key

    def _cancel_stripe_billing(
        self,
        *,
        subscription_id: str | None,
        customer_id: str | None,
        mode: Literal["test", "live"],
    ) -> None:
        api_key = self._stripe_api_key(mode)
        if not api_key:
            if subscription_id or customer_id:
                raise HTTPException(status_code=503, detail=f"Stripe {mode} mode is not configured for account deletion")
            return

        try:
            if subscription_id:
                stripe.Subscription.cancel(subscription_id, api_key=api_key)
            elif customer_id:
                subscriptions = stripe.Subscription.list(customer=customer_id, status="all", limit=100, api_key=api_key)
                for item in subscriptions.auto_paging_iter():
                    item_id = str(getattr(item, "id", "") or "")
                    status = str(getattr(item, "status", "") or "")
                    if item_id and status not in {"canceled", "incomplete_expired"}:
                        stripe.Subscription.cancel(item_id, api_key=api_key)
            if customer_id:
                try:
                    stripe.Customer.delete(customer_id, api_key=api_key)
                except stripe.error.InvalidRequestError:
                    pass
        except stripe.error.StripeError as exc:
            raise HTTPException(status_code=502, detail=f"Failed to cancel Stripe billing: {exc.user_message or str(exc)}")

    def delete_account(self, uid: str) -> DeleteAccountEnvelope:
        if not uid:
            raise HTTPException(status_code=401, detail="Unauthorized")

        user_snapshot = self._users.document(uid).get()
        user_data = user_snapshot.to_dict() or {}
        email = user_data.get("email")
        customer_ids = user_data.get("stripeCustomerIds") or {}
        subscription_ids = user_data.get("stripeSubscriptionIds") or {}
        if not isinstance(customer_ids, dict):
            customer_ids = {}
        if not isinstance(subscription_ids, dict):
            subscription_ids = {}

        legacy_mode = "test" if user_data.get("stripeMode") == "test" else "live"
        legacy_subscription_id = str(user_data.get("subscriptionId") or "").strip() or None
        legacy_customer_id = str(user_data.get("stripeCustomerId") or "").strip() or None
        if legacy_subscription_id and legacy_mode not in subscription_ids:
            subscription_ids[legacy_mode] = legacy_subscription_id
        if legacy_customer_id and legacy_mode not in customer_ids:
            customer_ids[legacy_mode] = legacy_customer_id

        self._email.notify_user(
            user_id=uid,
            email=email,
            notification_type="account_deleted",
            title="Your account has been deleted",
            message="Your CVOPTIMIZER account and associated data have been deleted. If this was not expected, contact support immediately.",
            metadata={},
            fail_silently=True,
        )

        for mode in ("test", "live"):
            self._cancel_stripe_billing(
                subscription_id=str(subscription_ids.get(mode) or "").strip() or None,
                customer_id=str(customer_ids.get(mode) or "").strip() or None,
                mode=mode,
            )

        # Retain consent evidence, but stop marketing before deleting the account.
        if self._db.collection("server_marketing").document(uid).get().exists:
            from uuid import uuid4
            from app.services.marketing_service import MarketingService, CONSENT_VERSION
            MarketingService(self._db).choose(uid, "unsubscribe", "account_settings", CONSENT_VERSION, str(uuid4()))

        self._db.collection("wallets").document(uid).delete()
        self._db.collection("cvs").document(uid).delete()
        self._db.collection("cover_letters").document(uid).delete()
        self._db.collection("build_cvs").document(uid).delete()

        self._delete_stream(self._db.collection("build_cvs").where("user_id", "==", uid).stream())
        self._delete_stream(self._db.collection("wallet_transactions").where("user_id", "==", uid).stream())
        self._delete_stream(self._db.collection("template_unlock_entitlements").where("user_id", "==", uid).stream())
        self._delete_stream(self._db.collection("stripe_subscriptions").where("uid", "==", uid).stream())

        self._users.document(uid).delete()

        try:
            firebase_auth.delete_user(uid)
        except firebase_auth.UserNotFoundError:
            pass
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Failed to delete Firebase account: {exc}")

        return DeleteAccountEnvelope()
