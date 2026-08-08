from __future__ import annotations

from typing import Dict, List

from fastapi import HTTPException

from app.core.firebase import get_firestore
from app.schemas.admin_shop_schema import AdminShopItemCreateRequest, AdminShopItemPatchRequest, AdminShopReorderRequest
from app.schemas.shop_schema import ShopCatalogItem
from app.services.shop_catalog_service import ShopCatalogService


class AdminShopService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._catalog = ShopCatalogService()
        self._collection = self._db.collection("shop_catalog")

    def list_items(self) -> List[ShopCatalogItem]:
        return self._catalog.list_all()

    def create_item(self, req: AdminShopItemCreateRequest) -> ShopCatalogItem:
        item_id = req.id or req.metadata.get("product_id") or req.metadata.get("template_id") or f"item_{req.type.value}_{req.sort_order}"
        payload = req.model_dump(exclude_none=True)
        payload["id"] = item_id
        item = ShopCatalogItem.model_validate(payload)
        self._collection.document(item_id).set(item.model_dump(mode="json"), merge=True)
        return self._catalog.get_item(item_id) or item

    def update_item(self, item_id: str, req: AdminShopItemPatchRequest) -> ShopCatalogItem:
        existing = self._catalog.get_item(item_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Shop item not found")
        merged: Dict = existing.model_dump(mode="json")
        patch = req.model_dump(exclude_none=True)
        if "metadata" in patch and patch["metadata"] is not None:
            merged["metadata"] = {**(merged.get("metadata") or {}), **patch["metadata"]}
            del patch["metadata"]
        merged.update(patch)
        item = ShopCatalogItem.model_validate(merged)
        self._collection.document(item_id).set(item.model_dump(mode="json"), merge=True)
        return self._catalog.get_item(item_id) or item

    def reorder_items(self, req: AdminShopReorderRequest) -> List[ShopCatalogItem]:
        batch = self._db.batch()
        for item in req.items:
            ref = self._collection.document(item.id)
            batch.set(ref, {"sort_order": item.sort_order}, merge=True)
        batch.commit()
        return self._catalog.list_all()
