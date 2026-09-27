from __future__ import annotations

from typing import Dict

from fastapi import Depends, HTTPException
from firebase_admin import auth

from app.core.config import get_settings
from app.core.security import verify_token


def get_user_role(uid: str) -> str | None:
    if not uid:
        return None
    account = auth.get_user(uid)
    claims = account.custom_claims or {}
    owners = {email.strip().lower() for email in get_settings().owner_admin_emails.split(",") if email.strip()}
    if account.disabled:
        return None
    if claims.get("admin") is True or claims.get("role") == "admin":
        return "admin"
    if account.email_verified and (account.email or "").lower() in owners:
        return "admin"
    return None


def is_admin_uid(uid: str) -> bool:
    return get_user_role(uid) == "admin"


def require_admin(user: Dict[str, str] = Depends(verify_token)) -> Dict[str, str]:
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if not is_admin_uid(uid):
        raise HTTPException(status_code=403, detail="Admin access required")
    return user
