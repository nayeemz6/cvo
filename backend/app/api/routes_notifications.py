from __future__ import annotations

from typing import Dict

from fastapi import APIRouter, Depends, HTTPException

from app.core.authz import is_admin_uid
from app.core.security import rate_limit, verify_token
from app.schemas.email_schema import NotificationDispatchEnvelope, NotificationDispatchRequest
from app.services.email_service import EmailService
from app.services.self_notification_service import dispatch_self_notification


router = APIRouter(dependencies=[Depends(rate_limit)])
email_service = EmailService()


@router.post("/dispatch", response_model=NotificationDispatchEnvelope)
async def dispatch_notification(req: NotificationDispatchRequest, user: Dict[str, str] = Depends(verify_token)):
    auth_uid = user.get("uid") or ""
    if not auth_uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if is_admin_uid(auth_uid):
        return email_service.dispatch_notification(req)
    return dispatch_self_notification(req, auth_uid, email_service)
