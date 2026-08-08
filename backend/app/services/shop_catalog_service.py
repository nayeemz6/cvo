from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.core.firebase import get_firestore
from app.schemas.shop_schema import (
    CatalogResponse,
    PointsPackMetadata,
    RewardedAdMetadata,
    ShopCatalogItem,
    ShopCatalogItemResponse,
    ShopItemType,
    ShopPlatform,
    ShopUiGroup,
    TemplateUnlockMetadata,
)


DEFAULT_SHOP_ITEMS: List[Dict[str, Any]] = [
    {
        "id": "points_200",
        "type": ShopItemType.points_pack.value,
        "title": "200 points",
        "description": "Top up your balance for CV tools and premium items.",
        "badge": "BEST VALUE",
        "ui_group": ShopUiGroup.buy_points.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 1,
        "metadata": {
            "billing_provider": "google_play",
            "product_id": "points_200",
            "points_amount": 200,
        },
    },
    {
        "id": "points_50",
        "type": ShopItemType.points_pack.value,
        "title": "50 points",
        "description": "Starter pack for lighter usage.",
        "badge": "STARTER",
        "ui_group": ShopUiGroup.buy_points.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 2,
        "metadata": {
            "billing_provider": "google_play",
            "product_id": "points_50",
            "points_amount": 50,
        },
    },
    {
        "id": "points_20",
        "type": ShopItemType.points_pack.value,
        "title": "20 points",
        "description": "Quick top-up pack.",
        "badge": "QUICK TOP-UP",
        "ui_group": ShopUiGroup.buy_points.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 3,
        "metadata": {
            "billing_provider": "google_play",
            "product_id": "points_20",
            "points_amount": 20,
        },
    },
    {
        "id": "tpl_modern",
        "type": ShopItemType.template_unlock.value,
        "title": "Modern Edge",
        "description": "Sharper hierarchy with stronger headings and a cleaner executive presentation.",
        "badge": "READY TO USE",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 1,
        "metadata": {
            "template_id": "modern",
            "cost_points": 10,
        },
    },
    {
        "id": "tpl_technical_sidebar",
        "type": ShopItemType.template_unlock.value,
        "title": "Technical Sidebar",
        "description": "Two-column technical layout with a skill-first sidebar and room for deeper project content.",
        "badge": "NEW",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 2,
        "metadata": {
            "template_id": "technical_sidebar",
            "cost_points": 12,
        },
    },
    {
        "id": "tpl_classic",
        "type": ShopItemType.template_unlock.value,
        "title": "Classic Serif",
        "description": "Traditional recruiter-friendly styling with restrained typography and formal tone.",
        "badge": "READY TO USE",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 3,
        "metadata": {
            "template_id": "classic",
            "cost_points": 10,
        },
    },
    {
        "id": "tpl_executive_clean",
        "type": ShopItemType.template_unlock.value,
        "title": "Executive Clean",
        "description": "Polished one-column layout with stronger hierarchy for professional and corporate roles.",
        "badge": "PREMIUM",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 4,
        "metadata": {
            "template_id": "executive_clean",
            "cost_points": 12,
        },
    },
    {
        "id": "tpl_minimal_serif",
        "type": ShopItemType.template_unlock.value,
        "title": "Minimal Serif",
        "description": "Formal serif presentation with restrained styling for traditional and graduate applications.",
        "badge": "PREMIUM",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 5,
        "metadata": {
            "template_id": "minimal_serif",
            "cost_points": 10,
        },
    },
    {
        "id": "tpl_graduate_starter",
        "type": ShopItemType.template_unlock.value,
        "title": "Graduate Starter",
        "description": "Entry-level layout that gives education, projects, and skills stronger early visibility.",
        "badge": "EARLY CAREER",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 6,
        "metadata": {
            "template_id": "graduate_starter",
            "cost_points": 8,
        },
    },
    {
        "id": "tpl_consulting_brief",
        "type": ShopItemType.template_unlock.value,
        "title": "Consulting Brief",
        "description": "Achievement-led layout with compact structure for consulting, analyst, and business roles.",
        "badge": "BUSINESS",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 7,
        "metadata": {
            "template_id": "consulting_brief",
            "cost_points": 12,
        },
    },
    {
        "id": "tpl_creative_minimal",
        "type": ShopItemType.template_unlock.value,
        "title": "Creative Minimal",
        "description": "Cleaner visual styling with softer structure for marketing, design-adjacent, and brand roles.",
        "badge": "CREATIVE",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 8,
        "metadata": {
            "template_id": "creative_minimal",
            "cost_points": 12,
        },
    },
    {
        "id": "tpl_academic_research",
        "type": ShopItemType.template_unlock.value,
        "title": "Academic Research",
        "description": "Formal research-friendly layout that reads well for publications, projects, and advanced study.",
        "badge": "ACADEMIC",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 9,
        "metadata": {
            "template_id": "academic_research",
            "cost_points": 10,
        },
    },
    {
        "id": "tpl_operations_dense",
        "type": ShopItemType.template_unlock.value,
        "title": "Operations Dense",
        "description": "High-density professional layout for operations, support, logistics, and delivery-heavy roles.",
        "badge": "DENSE",
        "ui_group": ShopUiGroup.templates.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 10,
        "metadata": {
            "template_id": "operations_dense",
            "cost_points": 10,
        },
    },
    {
        "id": "rewarded_default",
        "type": ShopItemType.rewarded_ad_reward.value,
        "title": "Watch Ad",
        "description": "Watch a rewarded ad to earn free points.",
        "badge": "FREE",
        "ui_group": ShopUiGroup.free_points.value,
        "platform": ShopPlatform.android.value,
        "is_active": True,
        "sort_order": 1,
        "metadata": {
            "reward_points": 10,
            "daily_limit": 5,
            "cooldown_seconds": 60,
            "ad_unit_key": "rewarded_default",
        },
    },
]


class ShopCatalogService:
    def __init__(self, collection_name: str = "shop_catalog") -> None:
        self._db = get_firestore()
        self._collection = self._db.collection(collection_name)

    def seed_defaults(self) -> None:
        snapshots = list(self._collection.limit(1).stream())
        if snapshots:
            return
        batch = self._db.batch()
        for item in DEFAULT_SHOP_ITEMS:
            ref = self._collection.document(item["id"])
            batch.set(ref, item, merge=True)
        batch.commit()

    def _serialize(self, snapshot) -> ShopCatalogItem:
        payload = snapshot.to_dict() or {}
        payload.setdefault("id", snapshot.id)
        return ShopCatalogItem.model_validate(payload)

    def list_all(self) -> List[ShopCatalogItem]:
        self.seed_defaults()
        snapshots = list(self._collection.order_by("sort_order").stream())
        return [self._serialize(snapshot) for snapshot in snapshots]

    def list_active(self, platform: ShopPlatform = ShopPlatform.android) -> List[ShopCatalogItem]:
        items = self.list_all()
        return [item for item in items if item.is_active and item.platform == platform]

    def get_item(self, item_id: str) -> Optional[ShopCatalogItem]:
        self.seed_defaults()
        snapshot = self._collection.document(item_id).get()
        if not snapshot.exists:
            return None
        return self._serialize(snapshot)

    def get_active_item(self, item_id: str, platform: ShopPlatform = ShopPlatform.android) -> Optional[ShopCatalogItem]:
        item = self.get_item(item_id)
        if not item or not item.is_active or item.platform != platform:
            return None
        return item

    def find_active_points_pack_by_product_id(self, product_id: str) -> Optional[ShopCatalogItem]:
        for item in self.list_active():
            if item.type != ShopItemType.points_pack:
                continue
            metadata = PointsPackMetadata.model_validate(item.metadata)
            if metadata.product_id == product_id:
                return item
        return None

    def find_active_template_item(self, template_id: str) -> Optional[ShopCatalogItem]:
        for item in self.list_active():
            if item.type != ShopItemType.template_unlock:
                continue
            metadata = TemplateUnlockMetadata.model_validate(item.metadata)
            if metadata.template_id == template_id:
                return item
        return None

    def get_active_reward_item(self, item_id: Optional[str] = None) -> Optional[ShopCatalogItem]:
        active_reward_items = [item for item in self.list_active() if item.type == ShopItemType.rewarded_ad_reward]
        if item_id:
            return next((item for item in active_reward_items if item.id == item_id), None)
        return active_reward_items[0] if active_reward_items else None

    def _to_response(self, item: ShopCatalogItem) -> ShopCatalogItemResponse:
        payload: Dict[str, Any] = item.model_dump()
        metadata = dict(item.metadata or {})
        payload["metadata"] = metadata
        if item.type == ShopItemType.points_pack:
            parsed = PointsPackMetadata.model_validate(metadata)
            payload.update(parsed.model_dump())
        elif item.type == ShopItemType.template_unlock:
            parsed = TemplateUnlockMetadata.model_validate(metadata)
            payload.update(parsed.model_dump())
        elif item.type == ShopItemType.rewarded_ad_reward:
            parsed = RewardedAdMetadata.model_validate(metadata)
            payload.update(parsed.model_dump())
        return ShopCatalogItemResponse.model_validate(payload)

    def get_grouped_catalog(self) -> CatalogResponse:
        items = [self._to_response(item) for item in self.list_active()]
        buy_points = sorted([item for item in items if item.ui_group == ShopUiGroup.buy_points], key=lambda item: item.sort_order)
        templates = sorted([item for item in items if item.ui_group == ShopUiGroup.templates], key=lambda item: item.sort_order)
        free_points = sorted([item for item in items if item.ui_group == ShopUiGroup.free_points], key=lambda item: item.sort_order)
        return CatalogResponse(
            buy_points=buy_points,
            templates=templates,
            free_points=free_points[0] if free_points else None,
        )
