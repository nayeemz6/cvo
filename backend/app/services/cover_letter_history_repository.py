from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List
from uuid import uuid4

from app.core.firebase import get_firestore


class CoverLetterHistoryRepository:
    def __init__(self) -> None:
        self._db = get_firestore()

    def _ref(self, uid: str):
        return self._db.collection("cover_letters").document(uid)

    def list_for_user(self, uid: str) -> List[Dict[str, Any]]:
        snapshot = self._ref(uid).get()
        if not snapshot.exists:
            return []
        data = snapshot.to_dict() or {}
        items = data.get("items") or []
        return sorted(items, key=lambda item: item.get("created_at", ""), reverse=True)

    def add_for_user(
        self,
        uid: str,
        *,
        source_type: str,
        job_description: str,
        tone: str,
        length: str,
        cover_letter: str,
        target_role: str | None,
        company_name: str | None,
        full_name: str | None,
    ) -> Dict[str, Any]:
        current = self.list_for_user(uid)
        item = {
            "id": f"cl_{uuid4().hex[:10]}",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "source_type": source_type,
            "job_description": job_description,
            "tone": tone,
            "length": length,
            "cover_letter": cover_letter,
            "target_role": target_role,
            "company_name": company_name,
            "full_name": full_name,
        }
        next_items = [item, *current][:20]
        self._ref(uid).set({"uid": uid, "items": next_items}, merge=True)
        return item

    def delete_for_user(self, uid: str, item_id: str) -> bool:
        current = self.list_for_user(uid)
        next_items = [item for item in current if item.get("id") != item_id]
        if len(next_items) == len(current):
            return False
        self._ref(uid).set({"uid": uid, "items": next_items}, merge=True)
        return True

    def get_item_for_user(self, uid: str, item_id: str) -> Dict[str, Any] | None:
        for item in self.list_for_user(uid):
            if item.get("id") == item_id:
                return item
        return None
