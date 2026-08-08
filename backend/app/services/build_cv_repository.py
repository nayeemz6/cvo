from __future__ import annotations
from datetime import datetime
from typing import Any, Dict, List
from fastapi import HTTPException
from firebase_admin import firestore
from app.core.firebase import get_firestore
from app.utils.build_cv_helpers import deep_merge_dict, normalize_build_cv_document, normalize_section_array


class BuildCVRepository:
    def __init__(self, collection_name: str = "build_cvs") -> None:
        self._db = get_firestore()
        self._collection = self._db.collection(collection_name)

    def _serialize_value(self, value: Any) -> Any:
        if isinstance(value, datetime):
            return value.isoformat()
        if isinstance(value, list):
            return [self._serialize_value(item) for item in value]
        if isinstance(value, dict):
            return {key: self._serialize_value(item) for key, item in value.items()}
        return value

    def _serialize_snapshot(self, snapshot) -> Dict[str, Any]:
        data = normalize_build_cv_document(snapshot.to_dict() or {})
        data["id"] = snapshot.id
        return self._serialize_value(data)

    def _canonical_id(self, user_id: str) -> str:
        return user_id

    def _canonical_ref(self, user_id: str):
        return self._collection.document(self._canonical_id(user_id))

    def _cleanup_duplicates(self, user_id: str, keep_id: str) -> None:
        snapshots = list(self._collection.where("user_id", "==", user_id).stream())
        for snapshot in snapshots:
            if snapshot.id != keep_id:
                snapshot.reference.delete()

    def _snapshot_sort_value(self, snapshot) -> datetime:
        data = snapshot.to_dict() or {}
        value = data.get("updated_at") or data.get("created_at")
        if isinstance(value, datetime):
            return value
        return datetime.min

    def _ensure_single_snapshot(self, user_id: str):
        canonical_ref = self._canonical_ref(user_id)
        canonical_snapshot = canonical_ref.get()
        if canonical_snapshot.exists:
            self._cleanup_duplicates(user_id, canonical_snapshot.id)
            return canonical_snapshot

        snapshots = list(self._collection.where("user_id", "==", user_id).stream())
        if not snapshots:
            return None

        snapshots.sort(key=self._snapshot_sort_value, reverse=True)
        latest = snapshots[0]
        latest_data = normalize_build_cv_document(latest.to_dict() or {})
        canonical_ref.set({
            **latest_data,
            "id": canonical_ref.id,
            "user_id": user_id,
            "source_type": "build_cv",
            "created_at": latest_data.get("created_at") or firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        self._cleanup_duplicates(user_id, canonical_ref.id)
        return canonical_ref.get()

    def create(self, user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        existing_snapshot = self._ensure_single_snapshot(user_id)
        canonical_ref = self._canonical_ref(user_id)
        if existing_snapshot and existing_snapshot.exists:
            existing_data = existing_snapshot.to_dict() or {}
            merged = deep_merge_dict(existing_data, payload) if payload else existing_data
            normalized = normalize_build_cv_document(merged)
            canonical_ref.set({
                **normalized,
                "id": canonical_ref.id,
                "user_id": user_id,
                "source_type": "build_cv",
                "created_at": existing_data.get("created_at") or firestore.SERVER_TIMESTAMP,
                "updated_at": firestore.SERVER_TIMESTAMP,
            })
            self._cleanup_duplicates(user_id, canonical_ref.id)
            return self.get_for_user(user_id, canonical_ref.id)

        normalized = normalize_build_cv_document(payload)
        canonical_ref.set({
            **normalized,
            "id": canonical_ref.id,
            "user_id": user_id,
            "source_type": "build_cv",
            "created_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        return self.get_for_user(user_id, canonical_ref.id)

    def list_for_user(self, user_id: str) -> List[Dict[str, Any]]:
        current = self.get_current_for_user(user_id)
        return [current] if current else []

    def get_current_for_user(self, user_id: str) -> Dict[str, Any] | None:
        snapshot = self._ensure_single_snapshot(user_id)
        if not snapshot or not snapshot.exists:
            return None
        return self._serialize_snapshot(snapshot)

    def _resolve_single_snapshot(self, user_id: str):
        snapshot = self._ensure_single_snapshot(user_id)
        if not snapshot or not snapshot.exists:
            raise HTTPException(status_code=404, detail="Build CV not found")
        data = snapshot.to_dict() or {}
        if data.get("user_id") != user_id:
            raise HTTPException(status_code=404, detail="Build CV not found")
        return snapshot

    def get_for_user(self, user_id: str, _cv_id: str) -> Dict[str, Any]:
        snapshot = self._resolve_single_snapshot(user_id)
        return self._serialize_snapshot(snapshot)

    def get_raw_for_user(self, user_id: str, _cv_id: str) -> Dict[str, Any]:
        snapshot = self._resolve_single_snapshot(user_id)
        return snapshot.to_dict() or {}

    def replace(self, user_id: str, _cv_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        snapshot = self._resolve_single_snapshot(user_id)
        existing = snapshot.to_dict() or {}
        canonical_ref = self._canonical_ref(user_id)
        normalized = normalize_build_cv_document(payload)
        canonical_ref.set({
            **normalized,
            "id": canonical_ref.id,
            "user_id": user_id,
            "source_type": "build_cv",
            "created_at": existing.get("created_at") or firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        self._cleanup_duplicates(user_id, canonical_ref.id)
        return self.get_for_user(user_id, canonical_ref.id)

    def delete(self, user_id: str, _cv_id: str) -> None:
        canonical_ref = self._canonical_ref(user_id)
        canonical_ref.delete()
        self._cleanup_duplicates(user_id, keep_id="__none__")

    def duplicate(self, _user_id: str, _cv_id: str) -> Dict[str, Any]:
        raise HTTPException(status_code=400, detail="Only one Build CV is allowed per user")

    def patch_fields(self, user_id: str, _cv_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        snapshot = self._resolve_single_snapshot(user_id)
        existing = snapshot.to_dict() or {}
        merged = deep_merge_dict(existing, patch)
        normalized = normalize_build_cv_document(merged)
        canonical_ref = self._canonical_ref(user_id)
        canonical_ref.set({
            **normalized,
            "id": canonical_ref.id,
            "user_id": user_id,
            "source_type": "build_cv",
            "created_at": existing.get("created_at") or firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        })
        self._cleanup_duplicates(user_id, canonical_ref.id)
        return self.get_for_user(user_id, canonical_ref.id)

    def add_list_item(self, user_id: str, cv_id: str, section_name: str, item: Dict[str, Any]) -> Dict[str, Any]:
        existing = self.get_raw_for_user(user_id, cv_id)
        section = normalize_section_array(existing.get(section_name))
        section.append(item)
        return self.patch_fields(user_id, cv_id, {section_name: section})

    def update_list_item(self, user_id: str, cv_id: str, section_name: str, item_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        existing = self.get_raw_for_user(user_id, cv_id)
        section = normalize_section_array(existing.get(section_name))
        found = False
        for index, item in enumerate(section):
            if item.get("id") == item_id:
                section[index] = deep_merge_dict(item, patch)
                section[index]["id"] = item_id
                found = True
                break
        if not found:
            raise HTTPException(status_code=404, detail=f"Item not found in {section_name}")
        return self.patch_fields(user_id, cv_id, {section_name: section})

    def delete_list_item(self, user_id: str, cv_id: str, section_name: str, item_id: str) -> Dict[str, Any]:
        existing = self.get_raw_for_user(user_id, cv_id)
        section = normalize_section_array(existing.get(section_name))
        filtered = [item for item in section if item.get("id") != item_id]
        if len(filtered) == len(section):
            raise HTTPException(status_code=404, detail=f"Item not found in {section_name}")
        return self.patch_fields(user_id, cv_id, {section_name: filtered})
