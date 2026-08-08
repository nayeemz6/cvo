from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, model_validator

class ShopItemType(str, Enum):
    points_pack = "points_pack"
    template_unlock = "template_unlock"
    rewarded_ad_reward = "rewarded_ad_reward"


class ShopUiGroup(str, Enum):
    buy_points = "buy_points"
    templates = "templates"
    free_points = "free_points"


class ShopPlatform(str, Enum):
    android = "android"


class WalletDirection(str, Enum):
    credit = "credit"
    debit = "debit"


class WalletReason(str, Enum):
    play_purchase = "play_purchase"
    rewarded_ad = "rewarded_ad"
    template_unlock = "template_unlock"
    admin_adjustment = "admin_adjustment"
    refund_reversal = "refund_reversal"
    feature_use = "feature_use"


class PurchaseStatus(str, Enum):
    pending = "pending"
    verified = "verified"
    rejected = "rejected"
    duplicate = "duplicate"
    refunded = "refunded"


class TransactionStatus(str, Enum):
    completed = "completed"
    rejected = "rejected"
    pending = "pending"


class PointsPackMetadata(BaseModel):
    billing_provider: Literal["google_play"]
    product_id: str
    points_amount: int = Field(gt=0)
    price_text: Optional[str] = None


class TemplateUnlockMetadata(BaseModel):
    template_id: str
    cost_points: int = Field(ge=0)
    preview_image_url: Optional[str] = None


class RewardedAdMetadata(BaseModel):
    reward_points: int = Field(gt=0)
    daily_limit: int = Field(gt=0)
    cooldown_seconds: int = Field(ge=0)
    ad_unit_key: Optional[str] = None


class ShopCatalogItem(BaseModel):
    id: str
    type: ShopItemType
    title: str
    description: str = ""
    badge: Optional[str] = None
    ui_group: ShopUiGroup
    platform: ShopPlatform = ShopPlatform.android
    is_active: bool = True
    sort_order: int = 0
    metadata: Dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_metadata(self):
        if self.type == ShopItemType.points_pack:
            PointsPackMetadata.model_validate(self.metadata)
        elif self.type == ShopItemType.template_unlock:
            TemplateUnlockMetadata.model_validate(self.metadata)
        elif self.type == ShopItemType.rewarded_ad_reward:
            RewardedAdMetadata.model_validate(self.metadata)
        return self


class ShopCatalogItemResponse(BaseModel):
    id: str
    type: ShopItemType
    title: str
    description: str = ""
    badge: Optional[str] = None
    ui_group: ShopUiGroup
    platform: ShopPlatform = ShopPlatform.android
    is_active: bool = True
    sort_order: int = 0
    product_id: Optional[str] = None
    points_amount: Optional[int] = None
    billing_provider: Optional[str] = None
    template_id: Optional[str] = None
    cost_points: Optional[int] = None
    preview_image_url: Optional[str] = None
    reward_points: Optional[int] = None
    daily_limit: Optional[int] = None
    cooldown_seconds: Optional[int] = None
    ad_unit_key: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class CatalogResponse(BaseModel):
    buy_points: List[ShopCatalogItemResponse] = Field(default_factory=list)
    templates: List[ShopCatalogItemResponse] = Field(default_factory=list)
    free_points: Optional[ShopCatalogItemResponse] = None


class PurchaseVerifyRequest(BaseModel):
    product_id: str
    purchase_token: str
    order_id: Optional[str] = None
    package_name: Optional[str] = None
    purchase_payload: Optional[Dict[str, Any]] = None


class PurchaseVerifyResponse(BaseModel):
    success: bool
    message: str
    wallet: Dict[str, Any]
    granted_points: int = 0
    purchase_status: PurchaseStatus


class RewardedAdRequest(BaseModel):
    reward_item_id: Optional[str] = None
    catalog_item_id: Optional[str] = None
    ad_session_id: Optional[str] = None
    rewarded_event_payload: Optional[Dict[str, Any]] = None


class RewardedAdResponse(BaseModel):
    success: bool
    message: str
    wallet: Dict[str, Any]
    granted_points: int


class TemplateUnlockRequest(BaseModel):
    catalog_item_id: Optional[str] = None
    template_id: Optional[str] = None


class TemplateUnlockState(BaseModel):
    template_id: str
    unlocked: bool = True
    unlocked_at: Optional[str] = None
    cost_points: Optional[int] = None


class TemplateUnlockResponse(BaseModel):
    success: bool
    message: str
    wallet: Dict[str, Any]
    unlock: TemplateUnlockState


class UnlockedTemplatesResponse(BaseModel):
    unlocked_templates: List[str] = Field(default_factory=list)


class FeatureSpendRequest(BaseModel):
    amount: int = Field(gt=0)
    feature_key: str
    metadata: Dict[str, Any] = Field(default_factory=dict)


class FeatureSpendResponse(BaseModel):
    success: bool
    message: str
    wallet: Dict[str, Any]


class PurchaseTransactionRecord(BaseModel):
    id: str
    user_id: str
    provider: Literal["google_play"]
    product_id: str
    purchase_token: str
    order_id: Optional[str] = None
    package_name: Optional[str] = None
    status: PurchaseStatus
    points_granted: int = 0
    raw_verification_response: Optional[Dict[str, Any]] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class TemplateUnlockEntitlement(BaseModel):
    id: str
    user_id: str
    template_id: str
    unlocked_via: str
    source_catalog_item_id: Optional[str] = None
    cost_points: int = 0
    unlocked_at: Optional[str] = None
