from __future__ import annotations

import logging
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import HTTPException
from firebase_admin import firestore

from app.core.firebase import get_firestore
from app.services.premium_access_service import PremiumAccessService

TOOLS = {"cvOptimizer", "atsChecker", "coverLetter"}
logger = logging.getLogger(__name__)


def daily_state(data: dict, day: str, now: float) -> tuple[int, dict]:
    pending = {key: expiry for key, expiry in (data.get("pending") or {}).items() if expiry > now}
    count = max(0, int(data.get("count") or 0)) if data.get("date") == day else 0
    return count, pending


class ToolUsageService:
    def __init__(self):
        self._db = get_firestore()
        self._access = PremiumAccessService()

    def _ref(self, uid: str, tool: str):
        if tool not in TOOLS:
            raise HTTPException(status_code=422, detail="Unknown tool")
        return self._db.collection("server_tool_usage").document(uid).collection("tools").document(tool)

    def _limit(self, uid: str, tool: str, enforce_daily: bool) -> int | None:
        self._access.require_tool_access(uid, tool)
        settings = self._db.collection("site_config").document("premium_settings").get().to_dict() or {}
        if not enforce_daily or not settings.get(f"{tool}DailyLimitEnabled", False):
            return None
        if settings.get("premiumEnabled") and self._access.is_premium(uid):
            return None
        return max(0, int(settings.get("freeDailyToolLimit", 3)))

    def status(self, uid: str, tool: str) -> dict:
        ref = self._ref(uid, tool)
        try:
            limit = self._limit(uid, tool, True)
        except HTTPException as exc:
            if exc.status_code != 403:
                raise
            return dict(limited=True, premiumRequired=True, limit=None, used=0, remaining=0, reached=True)
        day = datetime.now(timezone.utc).date().isoformat()
        count, pending = daily_state(ref.get().to_dict() or {}, day, time.time())
        used = count + sum(key.startswith(day + ":") for key in pending)
        return dict(limited=limit is not None, premiumRequired=False, limit=limit, used=used,
                    remaining=max(0, limit - used) if limit is not None else None,
                    reached=limit is not None and used >= limit)

    def reserve(self, uid: str, tool: str, enforce_daily: bool):
        ref = self._ref(uid, tool)
        limit = self._limit(uid, tool, enforce_daily)
        day = datetime.now(timezone.utc).date().isoformat()
        reservation = f"{day}:{uuid4().hex}"

        @firestore.transactional
        def claim(transaction):
            data = ref.get(transaction=transaction).to_dict() or {}
            count, pending = daily_state(data, day, time.time())
            today_pending = sum(key.startswith(day + ":") for key in pending)
            if limit is not None and count + today_pending >= limit:
                raise HTTPException(status_code=429, detail="Your daily tool limit has been reached. Please try again tomorrow.")
            # Expired reservations recover automatically after a crashed worker.
            pending[reservation] = time.time() + 900
            transaction.set(ref, {"date": day, "count": count, "pending": pending}, merge=["date", "count", "pending"])

        claim(self._db.transaction())
        return ref, day, reservation

    def finish(self, uid: str, tool: str, reservation, success: bool):
        ref, day, key = reservation
        user_ref = self._db.collection("users").document(uid)

        @firestore.transactional
        def complete(transaction):
            data = ref.get(transaction=transaction).to_dict() or {}
            pending = dict(data.get("pending") or {})
            if key not in pending:
                return
            del pending[key]
            count = int(data.get("count") or 0) + int(success and data.get("date") == day)
            transaction.update(ref, {"pending": pending, "count": count})
            if success:
                # The user document is a display mirror, never the authoritative limit.
                transaction.set(user_ref, {"toolUsage": {tool: {
                    "date": data["date"], "count": count, "totalUses": firestore.Increment(1),
                    "lastUsedAt": firestore.SERVER_TIMESTAMP,
                }}}, merge=True)

        complete(self._db.transaction())

    @contextmanager
    def use(self, uid: str, tool: str, enforce_daily: bool):
        reservation = self.reserve(uid, tool, enforce_daily)
        try:
            yield
        except BaseException:
            try:
                self.finish(uid, tool, reservation, False)
            except Exception:
                logger.exception("Could not release a tool reservation")
            raise
        else:
            self.finish(uid, tool, reservation, True)
