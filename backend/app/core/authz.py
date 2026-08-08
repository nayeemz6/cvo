from __future__ import annotations

from typing import Dict

from fastapi import Depends, HTTPException

from app.core.firebase import get_firestore
from app.core.security import verify_token


def get_user_role(uid: str) -> str | None:
    if not uid:
        return None
    db = get_firestore()
    snapshot = db.collection("users").document(uid).get()
    payload = snapshot.to_dict() or {}
    role = payload.get("role")
    return str(role).strip() if isinstance(role, str) and role.strip() else None


def is_admin_uid(uid: str) -> bool:
    return get_user_role(uid) == "admin"


def require_admin(user: Dict[str, str] = Depends(verify_token)) -> Dict[str, str]:
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if not is_admin_uid(uid):
        raise HTTPException(status_code=403, detail="Admin access required")
    return user
