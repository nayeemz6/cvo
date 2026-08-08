from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.authz import require_admin
from app.core.security import rate_limit
from app.schemas.admin_shop_schema import (
    AdminShopItemCreateRequest,
    AdminShopItemPatchRequest,
    AdminShopItemResponse,
    AdminShopItemsResponse,
    AdminShopReorderRequest,
)
from app.schemas.feature_pricing_schema import FeaturePricingPatchRequest, FeaturePricingSettings
from app.services.admin_shop_service import AdminShopService
from app.services.feature_pricing_service import FeaturePricingService

router = APIRouter(dependencies=[Depends(rate_limit)])
admin_shop_service = AdminShopService()
feature_pricing_service = FeaturePricingService()


@router.get("/shop/items", response_model=AdminShopItemsResponse)
async def list_shop_items(_user=Depends(require_admin)):
    return AdminShopItemsResponse(items=admin_shop_service.list_items())


@router.post("/shop/items", response_model=AdminShopItemResponse)
async def create_shop_item(req: AdminShopItemCreateRequest, _user=Depends(require_admin)):
    return AdminShopItemResponse(item=admin_shop_service.create_item(req))


@router.patch("/shop/items/{item_id}", response_model=AdminShopItemResponse)
async def update_shop_item(item_id: str, req: AdminShopItemPatchRequest, _user=Depends(require_admin)):
    return AdminShopItemResponse(item=admin_shop_service.update_item(item_id, req))


@router.post("/shop/items/reorder", response_model=AdminShopItemsResponse)
async def reorder_shop_items(req: AdminShopReorderRequest, _user=Depends(require_admin)):
    return AdminShopItemsResponse(items=admin_shop_service.reorder_items(req))


@router.get("/settings/feature-pricing", response_model=FeaturePricingSettings)
async def get_admin_feature_pricing(_user=Depends(require_admin)):
    return feature_pricing_service.get_settings()


@router.patch("/settings/feature-pricing", response_model=FeaturePricingSettings)
async def update_admin_feature_pricing(req: FeaturePricingPatchRequest, _user=Depends(require_admin)):
    return feature_pricing_service.update_settings(req)
