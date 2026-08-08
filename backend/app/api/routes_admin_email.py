from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.authz import require_admin
from app.core.security import rate_limit
from app.schemas.email_schema import (
    AdminJobAlertRequest,
    EmailDeliverySettingsEnvelope,
    EmailDeliverySettingsPatchRequest,
    EmailTestRequest,
    JobAlertBatchData,
    JobAlertBatchEnvelope,
    QueuedEnvelope,
)
from app.services.email_service import EmailService


router = APIRouter(dependencies=[Depends(rate_limit)])
email_service = EmailService()


@router.get("/settings/email-delivery", response_model=EmailDeliverySettingsEnvelope)
async def get_email_delivery_settings(_user=Depends(require_admin)):
    return email_service.get_settings_envelope()


@router.patch("/settings/email-delivery", response_model=EmailDeliverySettingsEnvelope)
async def update_email_delivery_settings(req: EmailDeliverySettingsPatchRequest, _user=Depends(require_admin)):
    return email_service.update_settings(req)


@router.post("/settings/email-delivery/test", response_model=QueuedEnvelope)
async def send_test_email(req: EmailTestRequest, _user=Depends(require_admin)):
    return email_service.send_test_email(str(req.to))


@router.post("/notifications/job-alerts", response_model=JobAlertBatchEnvelope)
async def dispatch_job_alerts(req: AdminJobAlertRequest, _user=Depends(require_admin)):
    queued = email_service.send_job_alerts(req)
    return JobAlertBatchEnvelope(data=JobAlertBatchData(queued=queued))
