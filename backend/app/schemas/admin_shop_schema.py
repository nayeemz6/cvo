from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from app.schemas.shop_schema import ShopCatalogItem, ShopItemType, ShopPlatform, ShopUiGroup


class AdminShopItemCreateRequest(BaseModel):
    id: Optional[str] = None
    type: ShopItemType
    title: str
    description: str = ""
    badge: Optional[str] = None
    ui_group: ShopUiGroup
    platform: ShopPlatform = ShopPlatform.android
    is_active: bool = True
    sort_order: int = 0
    metadata: Dict[str, Any] = Field(default_factory=dict)


class AdminShopItemPatchRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    badge: Optional[str] = None
    ui_group: Optional[ShopUiGroup] = None
    platform: Optional[ShopPlatform] = None
    is_active: Optional[bool] = None
    sort_order: Optional[int] = None
    metadata: Optional[Dict[str, Any]] = None


class AdminShopReorderItem(BaseModel):
    id: str
    sort_order: int


class AdminShopReorderRequest(BaseModel):
    items: List[AdminShopReorderItem]


class AdminShopItemsResponse(BaseModel):
    items: List[ShopCatalogItem]


class AdminShopItemResponse(BaseModel):
    success: bool = True
    item: ShopCatalogItem
