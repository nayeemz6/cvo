from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from app.core.firebase import get_firestore


@dataclass
class PremiumAccessState:
    is_premium: bool
    source: str | None = None
    status: str | None = None
    expires_at: datetime | None = None


class PremiumAccessService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._users = self._db.collection("users")

    def get_state(self, uid: str) -> PremiumAccessState:
        snapshot = self._users.document(uid).get()
        data = snapshot.to_dict() or {}
        status = data.get("subscriptionStatus")
        expires_at = data.get("premiumExpiry")
        if hasattr(expires_at, "replace") and getattr(expires_at, "tzinfo", None) is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        is_premium = bool(data.get("isPremium"))
        if status not in {"active", "manual"}:
            is_premium = False
        if expires_at and hasattr(expires_at, "timestamp"):
            is_premium = is_premium and expires_at > datetime.now(timezone.utc)
        return PremiumAccessState(
            is_premium=is_premium,
            source=(data.get("premiumSource") or None),
            status=(status or None),
            expires_at=expires_at if hasattr(expires_at, "timestamp") else None,
        )

    def is_premium(self, uid: str) -> bool:
        return self.get_state(uid).is_premium
