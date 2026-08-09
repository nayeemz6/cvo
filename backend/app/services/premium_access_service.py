from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException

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
        self._premium_settings = self._db.collection("site_config").document("premium_settings")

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

    def require_tool_access(self, uid: str, tool: str) -> None:
        settings = self._premium_settings.get().to_dict() or {}
        tool_setting = {
            "cvOptimizer": "cvOptimizerPremiumOnly",
            "atsChecker": "atsCheckerPremiumOnly",
            "coverLetter": "coverLetterPremiumOnly",
        }.get(tool)
        requires_premium = (
            bool(settings.get("premiumEnabled"))
            and bool(settings.get("premiumToolsOnly"))
            and bool(settings.get(tool_setting, True))
        )
        if requires_premium and not self.is_premium(uid):
            raise HTTPException(status_code=403, detail="A Pro subscription is required to use this tool.")
