from __future__ import annotations

from typing import Any, Dict, List, Optional

from firebase_admin import firestore

from app.core.firebase import get_firestore


def _serialize_timestamp(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except Exception:
            return value
    return value


class OptimizeCVHistoryRepository:
    def __init__(self) -> None:
        self._db = get_firestore()

    def _ref(self, uid: str):
        return self._db.collection("cvs").document(uid)

    def get_for_user(self, uid: str) -> Optional[Dict[str, Any]]:
        snapshot = self._ref(uid).get()
        if not snapshot.exists:
            return None
        data = snapshot.to_dict() or {}
        data.setdefault("id", snapshot.id)
        data.setdefault("uid", uid)
        return data

    def upsert(self, uid: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        existing = self.get_for_user(uid) or {}
        payload: Dict[str, Any] = {
            "id": uid,
            "uid": uid,
            "created_at": existing.get("created_at") or firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        }
        payload.update(patch)
        self._ref(uid).set(payload, merge=True)
        return self.get_for_user(uid) or payload

    def list_history(self, uid: str) -> List[Dict[str, Any]]:
        item = self.get_for_user(uid)
        if not item:
            return []
        history_item = {
            "id": item.get("id") or uid,
            "created_at": _serialize_timestamp(item.get("updated_at") or item.get("created_at")),
            "raw_text": item.get("raw_text"),
            "optimized_text": item.get("optimized_text"),
            "structured_cv": item.get("structured_cv"),
            "job_description": item.get("job_description"),
            "analysis_result": item.get("analysis_result"),
            "selected_suggestion_ids": item.get("selected_suggestion_ids") or [],
            "rewrite_candidates": item.get("rewrite_candidates") or [],
            "accepted_rewrite_ids": item.get("accepted_rewrite_ids") or [],
            "rejected_rewrite_ids": item.get("rejected_rewrite_ids") or [],
            "edited_rewrites": item.get("edited_rewrites") or {},
            "final_structured_cv": item.get("final_structured_cv"),
            "final_render_text": item.get("final_render_text"),
            "applied_rewrite_ids": item.get("applied_rewrite_ids") or [],
            "final_template_id": item.get("final_template_id") or "default",
        }
        return [history_item]

    def clear_optimize_state(self, uid: str) -> None:
        self._ref(uid).set(
            {
                "job_description": firestore.DELETE_FIELD,
                "analysis_result": firestore.DELETE_FIELD,
                "selected_suggestion_ids": firestore.DELETE_FIELD,
                "rewrite_candidates": firestore.DELETE_FIELD,
                "accepted_rewrite_ids": firestore.DELETE_FIELD,
                "rejected_rewrite_ids": firestore.DELETE_FIELD,
                "edited_rewrites": firestore.DELETE_FIELD,
                "final_structured_cv": firestore.DELETE_FIELD,
                "final_render_text": firestore.DELETE_FIELD,
                "applied_rewrite_ids": firestore.DELETE_FIELD,
                "final_template_id": firestore.DELETE_FIELD,
                "updated_at": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
