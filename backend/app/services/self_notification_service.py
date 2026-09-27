from firebase_admin import auth, firestore
from fastapi import HTTPException
from google.api_core.exceptions import AlreadyExists

from app.core.firebase import get_firestore
from app.schemas.email_schema import (
    NotificationDispatchData, NotificationDispatchEnvelope, NotificationDispatchRequest,
    NotificationPreferencesPayload,
)


def dispatch_self_notification(req: NotificationDispatchRequest, uid: str, email_service):
    if req.userId != uid:
        raise HTTPException(status_code=403, detail="You may only notify your own account")
    # Firebase sends verification links; billing events are sent by the billing service.
    if req.type in {"email_verification", "premium_started", "premium_cancelled", "premium_plan_changed"}:
        return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
    if req.type != "signup_welcome":
        raise HTTPException(status_code=403, detail="This notification requires administrator access")
    account = auth.get_user(uid)
    if not account.email:
        return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
    db = get_firestore()
    profile = db.collection("users").document(uid).get().to_dict() or {}
    preferences = NotificationPreferencesPayload(**(profile.get("notificationPreferences") or {}))
    if not preferences.emailEnabled:
        return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
    # Atomic create gives at-most-once delivery even for simultaneous browser requests.
    delivery = db.collection("server_notification_deliveries").document(uid).collection("events").document("welcome")
    try:
        delivery.create({"createdAt": firestore.SERVER_TIMESTAMP})
    except AlreadyExists:
        return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
    safe_request = NotificationDispatchRequest(
        userId=uid, email=account.email, type="signup_welcome",
        title="Welcome to CVOPTIMIZER", message="Your account has been created successfully.",
        preferences=preferences, metadata={},
    )
    return email_service.dispatch_notification(safe_request)
