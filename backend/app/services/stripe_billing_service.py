from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, Optional

import stripe
from fastapi import HTTPException
from firebase_admin import firestore

from app.core.config import get_settings
from app.core.firebase import get_firestore
from app.services.email_service import EmailService
from app.schemas.premium_schema import (
    CancelSubscriptionResponse,
    CreateCheckoutRequest,
    CreateCheckoutResponse,
    PremiumInterval,
    PremiumSettings,
    StripeMode,
)


DEFAULT_PREMIUM_SETTINGS = PremiumSettings(
    premiumEnabled=False,
    premiumPrice=3.95,
    premiumWeeklyPrice=0.95,
    premiumMonthlyPrice=3.95,
    premiumYearlyPrice=19.95,
    premiumYearlyDiscountPercentage=58,
    cvOptimizerDailyLimitEnabled=True,
    atsCheckerDailyLimitEnabled=True,
    coverLetterDailyLimitEnabled=False,
    premiumToolsOnly=False,
    cvOptimizerPremiumOnly=True,
    atsCheckerPremiumOnly=True,
    coverLetterPremiumOnly=True,
    freeDailyToolLimit=3,
    premiumCurrency="GBP",
    premiumInterval="monthly",
    stripeMode="live",
    premiumName="CVOPTIMIZER Pro",
    premiumDescription="Unlimited CV optimization, ATS tools, premium templates, and an ad-free experience.",
    premiumFeatures=[
        "Unlimited CV optimization runs",
        "Higher or removed daily tool limits",
        "Premium CV templates",
        "Ad-free usage for premium users",
    ],
    premiumCategories=["Optimize", "ATS", "Templates", "Ad-free"],
    freeCategories=["Build CV", "Basic preview"],
    adsEnabled=True,
    premiumUsersAdFree=True,
    premiumFaqs=[
        {
            "question": "Can I cancel anytime?",
            "answer": "Yes. You can manage and cancel your subscription from Stripe or your account billing area.",
        },
        {
            "question": "What happens after cancellation?",
            "answer": "Your premium access remains active until the end of the current billing period.",
        },
    ],
)


class StripeBillingService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._users = self._db.collection("users")
        self._premium_settings = self._db.collection("site_config").document("premium_settings")
        self._subscriptions = self._db.collection("stripe_subscriptions")
        self._webhook_events = self._db.collection("stripe_webhook_events")
        self._email = EmailService()

    def _stripe_api_key(self, mode: StripeMode) -> str:
        settings = get_settings()
        api_key = (
            settings.stripe_test_secret_key
            if mode == "test"
            else settings.stripe_live_secret_key
        )
        if not api_key:
            raise HTTPException(status_code=503, detail=f"Stripe {mode} mode is not configured")
        return api_key

    def _stripe_product_id(self, mode: StripeMode) -> Optional[str]:
        settings = get_settings()
        if mode == "test":
            return settings.stripe_test_premium_product_id
        return settings.stripe_live_premium_product_id

    def _webhook_secrets(self) -> list[str]:
        settings = get_settings()
        candidates = [
            settings.stripe_test_webhook_secret,
            settings.stripe_live_webhook_secret,
        ]
        return list(dict.fromkeys(secret for secret in candidates if secret))

    def _stripe_object_to_dict(self, value: Any) -> Dict[str, Any]:
        if not value:
            return {}
        if isinstance(value, dict):
            return value
        to_dict = getattr(value, "to_dict", None)
        if callable(to_dict):
            converted = to_dict()
            return converted if isinstance(converted, dict) else {}
        to_dict_recursive = getattr(value, "to_dict_recursive", None)
        if callable(to_dict_recursive):
            converted = to_dict_recursive()
            return converted if isinstance(converted, dict) else {}
        return {}

    def get_premium_settings(self) -> PremiumSettings:
        doc = self._premium_settings.get()
        payload = doc.to_dict() or {}
        merged = {**DEFAULT_PREMIUM_SETTINGS.model_dump(), **payload}
        return PremiumSettings.model_validate(merged)

    def _currency_minor_amount(self, settings: PremiumSettings, interval: PremiumInterval, currency: str) -> int:
        configured_currency = settings.premiumCurrency.upper()
        if currency.upper() != configured_currency:
            raise HTTPException(status_code=422, detail=f"Unsupported currency. Only {configured_currency} is configured.")
        amount_by_interval = {
            "weekly": settings.premiumWeeklyPrice,
            "monthly": settings.premiumMonthlyPrice,
            "yearly": settings.premiumYearlyPrice,
        }
        amount = amount_by_interval[interval]
        return int((Decimal(str(amount)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

    def _user_ref(self, uid: str):
        return self._users.document(uid)

    def _find_user_by_customer_id(self, customer_id: str) -> Optional[Dict[str, Any]]:
        results = list(self._users.where("stripeCustomerId", "==", customer_id).limit(1).stream())
        if not results:
            return None
        snapshot = results[0]
        data = snapshot.to_dict() or {}
        data["_id"] = snapshot.id
        return data

    def _ensure_customer(self, uid: str, email: str, mode: StripeMode) -> str:
        api_key = self._stripe_api_key(mode)
        user_data = (self._user_ref(uid).get().to_dict() or {})
        customer_ids = user_data.get("stripeCustomerIds") or {}
        if not isinstance(customer_ids, dict):
            customer_ids = {}
        existing_customer_id = str(customer_ids.get(mode) or user_data.get("stripeCustomerId") or "").strip()
        existing_mode = str(user_data.get("stripeMode") or "").strip()
        if existing_customer_id and (mode in customer_ids or not existing_mode or existing_mode == mode):
            try:
                customer = stripe.Customer.retrieve(existing_customer_id, api_key=api_key)
                if not getattr(customer, "deleted", False):
                    return existing_customer_id
            except stripe.error.InvalidRequestError:
                # The saved customer id no longer exists in the current Stripe account/mode.
                pass

        customer = stripe.Customer.create(
            email=email,
            metadata={"uid": uid},
            api_key=api_key,
        )
        customer_id = str(customer["id"])
        customer_ids[mode] = customer_id
        self._user_ref(uid).set(
            {
                "email": email,
                "stripeCustomerId": customer_id,
                "stripeCustomerIds": customer_ids,
                "stripeMode": mode,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        return customer_id

    def _ensure_product(self, premium_settings: PremiumSettings, mode: StripeMode) -> str:
        api_key = self._stripe_api_key(mode)
        configured_product_id = self._stripe_product_id(mode)
        if configured_product_id:
            try:
                product = stripe.Product.retrieve(configured_product_id, api_key=api_key)
            except stripe.error.InvalidRequestError as exc:
                raise HTTPException(
                    status_code=503,
                    detail="The configured Stripe premium product does not exist in this account or mode",
                ) from exc
            if not bool(getattr(product, "active", True)):
                raise HTTPException(status_code=503, detail="The configured Stripe premium product is inactive")
            return str(product.id)

        products = stripe.Product.list(active=True, limit=100, api_key=api_key)
        for item in products.auto_paging_iter():
            metadata = self._stripe_object_to_dict(getattr(item, "metadata", None))
            if metadata.get("app_product_key") == "cvoptimizer_pro":
                return str(item.id)

        product = stripe.Product.create(
            name=premium_settings.premiumName,
            description=premium_settings.premiumDescription,
            metadata={"app_product_key": "cvoptimizer_pro"},
            api_key=api_key,
        )
        return str(product.id)

    def _ensure_price(
        self,
        product_id: str,
        premium_settings: PremiumSettings,
        interval: PremiumInterval,
        currency: str,
        mode: StripeMode,
    ) -> str:
        api_key = self._stripe_api_key(mode)
        unit_amount = self._currency_minor_amount(premium_settings, interval, currency)
        prices = stripe.Price.list(product=product_id, active=True, limit=100, api_key=api_key)
        stripe_interval = {
            "weekly": "week",
            "monthly": "month",
            "yearly": "year",
        }[interval]
        currency_lower = currency.lower()
        for item in prices.auto_paging_iter():
            recurring = self._stripe_object_to_dict(getattr(item, "recurring", None))
            if (
                getattr(item, "currency", None) == currency_lower
                and int(getattr(item, "unit_amount", 0) or 0) == unit_amount
                and recurring.get("interval") == stripe_interval
            ):
                return str(item.id)

        price = stripe.Price.create(
            product=product_id,
            currency=currency_lower,
            unit_amount=unit_amount,
            recurring={"interval": stripe_interval},
            metadata={
                "app_product_key": "cvoptimizer_pro",
                "billing_interval": interval,
            },
            api_key=api_key,
        )
        return str(price.id)

    def create_checkout_session(self, auth_uid: str, auth_email: Optional[str], req: CreateCheckoutRequest) -> CreateCheckoutResponse:
        premium_settings = self.get_premium_settings()
        if not premium_settings.premiumEnabled:
            raise HTTPException(status_code=403, detail="Premium subscriptions are currently disabled")
        if auth_uid != req.uid:
            raise HTTPException(status_code=403, detail="Checkout uid does not match the authenticated user")
        if auth_email and auth_email.lower().strip() != req.email.lower().strip():
            raise HTTPException(status_code=403, detail="Checkout email does not match the authenticated user")

        settings = get_settings()
        if not settings.stripe_checkout_success_url or not settings.stripe_checkout_cancel_url:
            raise HTTPException(status_code=503, detail="Stripe checkout URLs are not configured")

        stripe_mode = premium_settings.stripeMode
        api_key = self._stripe_api_key(stripe_mode)
        customer_id = self._ensure_customer(req.uid, str(req.email), stripe_mode)
        product_id = self._ensure_product(premium_settings, stripe_mode)
        price_id = self._ensure_price(product_id, premium_settings, req.interval, req.currency, stripe_mode)

        session = stripe.checkout.Session.create(
            mode="subscription",
            customer=customer_id,
            client_reference_id=req.uid,
            success_url=settings.stripe_checkout_success_url,
            cancel_url=settings.stripe_checkout_cancel_url,
            line_items=[{"price": price_id, "quantity": 1}],
            metadata={
                "uid": req.uid,
                "email": str(req.email),
                "interval": req.interval,
                "currency": req.currency,
                "stripe_mode": stripe_mode,
            },
            subscription_data={
                "metadata": {
                    "uid": req.uid,
                    "email": str(req.email),
                    "interval": req.interval,
                    "currency": req.currency,
                    "stripe_mode": stripe_mode,
                }
            },
            api_key=api_key,
        )
        return CreateCheckoutResponse(
            checkout_url=str(session.url),
            subscription_id=(str(session.subscription) if getattr(session, "subscription", None) else None),
            customer_id=customer_id,
            price_id=price_id,
        )

    def cancel_subscription(self, auth_uid: str) -> CancelSubscriptionResponse:
        user_data = (self._user_ref(auth_uid).get().to_dict() or {})
        subscription_id = str(user_data.get("subscriptionId") or "").strip()
        if not subscription_id:
            raise HTTPException(status_code=404, detail="No active Stripe subscription found for this user")
        stored_mode = str(user_data.get("stripeMode") or self.get_premium_settings().stripeMode)
        stripe_mode: StripeMode = "test" if stored_mode == "test" else "live"
        api_key = self._stripe_api_key(stripe_mode)

        try:
            subscription = stripe.Subscription.modify(
                subscription_id,
                cancel_at_period_end=True,
                api_key=api_key,
            )
        except stripe.error.InvalidRequestError as exc:
            raise HTTPException(status_code=404, detail=str(exc.user_message or "Subscription not found"))

        self._email.notify_user(
            user_id=auth_uid,
            email=user_data.get("email"),
            notification_type="premium_cancelled",
            title="Your premium subscription will end at period end",
            message="Your cancellation has been scheduled. Premium access remains active until the end of your current billing period.",
            metadata={"subscriptionId": subscription_id},
            fail_silently=True,
        )
        self._handle_subscription_event(subscription)

        current_period_end = getattr(subscription, "current_period_end", None)
        current_period_end_dt = (
            datetime.fromtimestamp(current_period_end, tz=timezone.utc)
            if current_period_end
            else None
        )
        return CancelSubscriptionResponse(
            success=True,
            subscription_id=str(getattr(subscription, "id", "") or subscription_id),
            cancel_at_period_end=bool(getattr(subscription, "cancel_at_period_end", True)),
            current_period_end=current_period_end_dt,
        )

    def construct_event(self, payload: bytes, signature: Optional[str]) -> Any:
        webhook_secrets = self._webhook_secrets()
        if not webhook_secrets:
            raise HTTPException(status_code=503, detail="Stripe webhook secrets are not configured")

        for webhook_secret in webhook_secrets:
            try:
                return stripe.Webhook.construct_event(
                    payload=payload,
                    sig_header=signature or "",
                    secret=webhook_secret,
                )
            except stripe.error.SignatureVerificationError:
                continue
            except ValueError as exc:
                raise HTTPException(status_code=400, detail="Invalid Stripe webhook payload") from exc

        raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature")

    def _is_processed_event(self, event_id: str) -> bool:
        return self._webhook_events.document(event_id).get().exists

    def _mark_event_processed(self, event_id: str, event_type: str) -> None:
        self._webhook_events.document(event_id).set(
            {
                "id": event_id,
                "type": event_type,
                "processedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )

    def _fallback_expiry(self, interval: str) -> datetime:
        now = datetime.now(timezone.utc)
        duration_days = {"weekly": 7, "monthly": 30, "yearly": 365}.get(interval, 30)
        return now + timedelta(days=duration_days)

    def _map_status(self, stripe_status: str) -> str:
        if stripe_status in {"active", "trialing", "past_due"}:
            return "active"
        return "cancelled"

    def _stripe_mode_from_object(self, value: Any) -> StripeMode:
        livemode = value.get("livemode") if isinstance(value, dict) else getattr(value, "livemode", False)
        return "live" if bool(livemode) else "test"

    def _apply_subscription_to_user(
        self,
        *,
        uid: str,
        customer_id: Optional[str],
        subscription_id: str,
        interval: str,
        stripe_status: str,
        current_period_end: Optional[int],
        price_id: Optional[str],
        stripe_mode: StripeMode,
    ) -> None:
        premium_status = self._map_status(stripe_status)
        expiry = (
            datetime.fromtimestamp(current_period_end, tz=timezone.utc)
            if current_period_end
            else self._fallback_expiry(interval)
        )
        is_premium = premium_status == "active"
        existing_user = self._user_ref(uid).get().to_dict() or {}
        existing_premium_since = existing_user.get("premiumSince")
        existing_status = str(existing_user.get("subscriptionStatus") or "").strip()
        existing_interval = str(existing_user.get("premiumInterval") or "").strip()
        existing_expiry = existing_user.get("premiumExpiry")
        subscription_ids = existing_user.get("stripeSubscriptionIds") or {}
        if not isinstance(subscription_ids, dict):
            subscription_ids = {}
        subscription_ids[stripe_mode] = subscription_id

        self._user_ref(uid).set(
            {
                "isPremium": is_premium,
                "premiumSource": "web",
                "premiumSince": existing_premium_since or firestore.SERVER_TIMESTAMP,
                "premiumExpiry": expiry,
                "premiumInterval": interval,
                "subscriptionId": subscription_id,
                "stripeSubscriptionIds": subscription_ids,
                "subscriptionStatus": premium_status,
                "stripeCustomerId": customer_id,
                "stripePriceId": price_id,
                "stripeMode": stripe_mode,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        self._subscriptions.document(subscription_id).set(
            {
                "id": subscription_id,
                "uid": uid,
                "customerId": customer_id,
                "priceId": price_id,
                "stripeMode": stripe_mode,
                "premiumInterval": interval,
                "subscriptionStatus": premium_status,
                "premiumExpiry": expiry,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        if is_premium:
            if existing_status != "active":
                self._email.notify_user(
                    user_id=uid,
                    email=existing_user.get("email"),
                    notification_type="premium_started",
                    title="Your premium access is active",
                    message="Your CVOPTIMIZER premium subscription is active. You now have access to the full premium experience.",
                    metadata={"subscriptionId": subscription_id, "interval": interval},
                    fail_silently=True,
                )
            elif existing_interval and existing_interval != interval:
                self._email.notify_user(
                    user_id=uid,
                    email=existing_user.get("email"),
                    notification_type="premium_plan_changed",
                    title="Your premium plan has changed",
                    message=f"Your premium subscription has been updated to the {interval} plan.",
                    metadata={"subscriptionId": subscription_id, "interval": interval},
                    fail_silently=True,
                )
            elif isinstance(existing_expiry, datetime) and expiry > (existing_expiry + timedelta(hours=12)):
                self._email.notify_user(
                    user_id=uid,
                    email=existing_user.get("email"),
                    notification_type="premium_extended",
                    title="Your premium access has been extended",
                    message="Your premium subscription has renewed successfully and your access has been extended.",
                    metadata={"subscriptionId": subscription_id, "interval": interval},
                    fail_silently=True,
                )

    def _cancel_user_subscription(
        self,
        *,
        uid: str,
        customer_id: Optional[str],
        subscription_id: str,
        interval: str,
        current_period_end: Optional[int],
        price_id: Optional[str],
        stripe_mode: StripeMode,
    ) -> None:
        existing_user = self._user_ref(uid).get().to_dict() or {}
        previous_status = str(existing_user.get("subscriptionStatus") or "").strip()
        subscription_ids = existing_user.get("stripeSubscriptionIds") or {}
        if not isinstance(subscription_ids, dict):
            subscription_ids = {}
        subscription_ids[stripe_mode] = subscription_id
        expiry = (
            datetime.fromtimestamp(current_period_end, tz=timezone.utc)
            if current_period_end
            else self._fallback_expiry(interval)
        )
        self._user_ref(uid).set(
            {
                "isPremium": False,
                "premiumSource": "web",
                "premiumExpiry": expiry,
                "premiumInterval": interval,
                "subscriptionId": subscription_id,
                "stripeSubscriptionIds": subscription_ids,
                "subscriptionStatus": "cancelled",
                "stripeCustomerId": customer_id,
                "stripePriceId": price_id,
                "stripeMode": stripe_mode,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        self._subscriptions.document(subscription_id).set(
            {
                "id": subscription_id,
                "uid": uid,
                "customerId": customer_id,
                "priceId": price_id,
                "stripeMode": stripe_mode,
                "premiumInterval": interval,
                "subscriptionStatus": "cancelled",
                "premiumExpiry": expiry,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        if previous_status != "cancelled":
            self._email.notify_user(
                user_id=uid,
                email=existing_user.get("email"),
                notification_type="premium_terminated",
                title="Your premium access has ended",
                message="Your premium subscription is no longer active. You can restart premium at any time from billing.",
                metadata={"subscriptionId": subscription_id, "interval": interval},
                fail_silently=True,
            )

    def _resolve_uid_for_subscription(self, subscription: Any) -> Optional[str]:
        metadata = self._stripe_object_to_dict(getattr(subscription, "metadata", None))
        uid = (metadata.get("uid") or "").strip()
        if uid:
            return uid
        customer_id = getattr(subscription, "customer", None)
        if not customer_id:
            return None
        user = self._find_user_by_customer_id(str(customer_id))
        return user["_id"] if user else None

    def process_webhook_event(self, event: Any) -> None:
        event_id = str(getattr(event, "id", None) or "")
        event_type = str(getattr(event, "type", None) or "")
        if not event_id or not event_type:
            raise HTTPException(status_code=400, detail="Stripe webhook event is missing id or type")
        if self._is_processed_event(event_id):
            return

        data = getattr(event, "data", None)
        obj = getattr(data, "object", None) or {}
        stripe_mode = self._stripe_mode_from_object(event)

        if event_type == "checkout.session.completed":
            if getattr(obj, "mode", None) == "subscription" and getattr(obj, "subscription", None):
                subscription = stripe.Subscription.retrieve(
                    str(obj.subscription),
                    api_key=self._stripe_api_key(stripe_mode),
                )
                self._handle_subscription_event(subscription)
        elif event_type in {"customer.subscription.created", "customer.subscription.updated"}:
            self._handle_subscription_event(obj)
        elif event_type == "customer.subscription.deleted":
            self._handle_subscription_event(obj, force_cancelled=True)

        self._mark_event_processed(event_id, event_type)

    def _handle_subscription_event(self, subscription: Any, force_cancelled: bool = False) -> None:
        uid = self._resolve_uid_for_subscription(subscription)
        if not uid:
            return

        subscription_id = str(getattr(subscription, "id", None) or "")
        if not subscription_id:
            return

        subscription_data = self._stripe_object_to_dict(subscription)
        items_container = subscription_data.get("items") or {}
        items_data = self._stripe_object_to_dict(items_container).get("data") or [{}]
        item = self._stripe_object_to_dict(items_data[0])
        price = self._stripe_object_to_dict(item.get("price"))
        recurring = self._stripe_object_to_dict(price.get("recurring"))
        stripe_interval = recurring.get("interval")
        interval = "weekly" if stripe_interval == "week" else "yearly" if stripe_interval == "year" else "monthly"
        customer_id = str(getattr(subscription, "customer", None) or "") or None
        price_id = str(price.get("id") or "") or None
        current_period_end = subscription_data.get("current_period_end") or item.get("current_period_end")
        stripe_status = "cancelled" if force_cancelled else str(getattr(subscription, "status", None) or "cancelled")
        stripe_mode = self._stripe_mode_from_object(subscription)

        # An unfinished checkout must not grant access or cancel another paid subscription.
        if stripe_status in {"incomplete", "incomplete_expired"}:
            return

        if self._map_status(stripe_status) == "active":
            self._apply_subscription_to_user(
                uid=uid,
                customer_id=customer_id,
                subscription_id=subscription_id,
                interval=interval,
                stripe_status=stripe_status,
                current_period_end=current_period_end,
                price_id=price_id,
                stripe_mode=stripe_mode,
            )
        else:
            self._cancel_user_subscription(
                uid=uid,
                customer_id=customer_id,
                subscription_id=subscription_id,
                interval=interval,
                current_period_end=current_period_end,
                price_id=price_id,
                stripe_mode=stripe_mode,
            )
