import secrets
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Response
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

from app.core.authz import require_admin
from app.core.config import get_settings
from app.core.security import rate_limit, verify_token
from app.services.marketing_service import MarketingService

router = APIRouter(dependencies=[Depends(rate_limit)])


def service():
    return MarketingService()


class PreferenceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["subscribe", "resend", "unsubscribe", "dismiss", "decline"]
    source: Literal["email_signup", "google_prompt", "account_prompt", "account_settings"]
    consentVersion: str = Field(max_length=40)
    operationId: UUID


class TokenRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(pattern=r"^[a-f0-9]{64}$")


class CampaignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    uid: str = Field(min_length=1, max_length=128, pattern=r"^[^/]+$")
    campaignId: UUID
    subject: str = Field(min_length=1, max_length=150, pattern=r"^[^\r\n]+$")
    text: str = Field(min_length=1, max_length=20000)


class WebhookRequest(BaseModel):
    email: EmailStr
    event: str = Field(max_length=50)
    id: str | int


@router.get("/preferences")
def preferences(response: Response, user=Depends(verify_token), svc=Depends(service)):
    response.headers["Cache-Control"] = "no-store"
    return svc.status(user["uid"])


@router.post("/preferences")
def choose(body: PreferenceRequest, background: BackgroundTasks, user=Depends(verify_token), svc=Depends(service)):
    result = svc.choose(user["uid"], body.action, body.source, body.consentVersion, str(body.operationId), deliver_now=False)
    delivery_id = result.pop("deliveryId", None)
    if delivery_id:
        background.add_task(svc.deliver, delivery_id)
    return result


@router.post("/confirm")
def confirm(body: TokenRequest, svc=Depends(service)):
    return svc.apply_token(body.token, "confirm")


@router.post("/unsubscribe")
def unsubscribe(body: TokenRequest, svc=Depends(service)):
    return svc.apply_token(body.token, "unsubscribe")


@router.post("/webhook")
def webhook(body: WebhookRequest, x_marketing_webhook_secret: str = Header(default=""), svc=Depends(service)):
    expected = get_settings().marketing_webhook_secret
    if not expected or not secrets.compare_digest(expected, x_marketing_webhook_secret):
        raise HTTPException(401, "Invalid webhook authentication.")
    events = {"hard_bounce": "hard_bounce", "hardBounce": "hard_bounce", "soft_bounce": "soft_bounce",
              "softBounce": "soft_bounce", "spam": "complaint", "blocked": "blocked",
              "invalid": "invalid", "unsubscribed": "unsubscribed"}
    if body.event in events:
        svc.suppress(str(body.email), events[body.event], f"{body.id}:{body.event}:{body.email}")
    return {"received": True}


@router.post("/campaign-delivery", dependencies=[Depends(require_admin)])
def campaign(body: CampaignRequest, svc=Depends(service)):
    return svc.queue_campaign(body.uid, str(body.campaignId), body.subject, body.text)


@router.post("/retry", dependencies=[Depends(require_admin)])
def retry(svc=Depends(service)):
    return svc.retry_outbox()


def require_worker(authorization: str = Header(default="")):
    settings = get_settings()
    if not settings.marketing_worker_audience or not settings.marketing_worker_service_account:
        raise HTTPException(503, "Marketing worker is not configured.")
    try:
        scheme, token = authorization.split(" ", 1)
        if scheme.lower() != "bearer":
            raise ValueError()
        claims = id_token.verify_oauth2_token(token, GoogleRequest(), settings.marketing_worker_audience)
        if claims.get("email") != settings.marketing_worker_service_account or claims.get("email_verified") is not True:
            raise ValueError()
    except Exception:
        raise HTTPException(401, "Invalid worker authentication.") from None


@router.post("/worker/retry", dependencies=[Depends(require_worker)])
def worker_retry(svc=Depends(service)):
    return svc.retry_outbox()
