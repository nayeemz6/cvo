from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request

from app.core.security import rate_limit, verify_token
from app.core.authz import require_admin
from app.services.subscription_earnings import get_subscription_earnings
from app.schemas.premium_schema import (
    CancelSubscriptionResponse,
    CreateCheckoutRequest,
    CreateCheckoutResponse,
    PremiumSettings,
    PremiumWebhookResponse,
)
from app.services.stripe_billing_service import StripeBillingService


router = APIRouter()
service = StripeBillingService()


@router.get("/earnings", dependencies=[Depends(rate_limit), Depends(require_admin)])
def subscription_earnings():
    return get_subscription_earnings()


@router.get("/settings", response_model=PremiumSettings, dependencies=[Depends(rate_limit)])
async def get_premium_settings():
    return service.get_premium_settings()


@router.post("/checkout", response_model=CreateCheckoutResponse, dependencies=[Depends(rate_limit)])
async def create_premium_checkout(req: CreateCheckoutRequest, user=Depends(verify_token)):
    return service.create_checkout_session(
        auth_uid=user.get("uid") or "",
        auth_email=user.get("email"),
        req=req,
    )


@router.post("/cancel", response_model=CancelSubscriptionResponse, dependencies=[Depends(rate_limit)])
async def cancel_premium_subscription(user=Depends(verify_token)):
    return service.cancel_subscription(
        auth_uid=user.get("uid") or "",
    )


@router.post("/webhook", response_model=PremiumWebhookResponse)
async def stripe_webhook(
    request: Request,
    stripe_signature: str | None = Header(default=None, alias="Stripe-Signature"),
):
    payload = await request.body()
    event = service.construct_event(payload, stripe_signature)
    service.process_webhook_event(event)
    return PremiumWebhookResponse(
        received=True,
        event_id=str(getattr(event, "id", None) or ""),
        event_type=str(getattr(event, "type", None) or ""),
    )
