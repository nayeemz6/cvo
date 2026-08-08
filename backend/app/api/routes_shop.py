from __future__ import annotations

from typing import Dict

from fastapi import APIRouter, Depends, HTTPException

from app.core.security import rate_limit, verify_token
from app.schemas.shop_schema import (
    CatalogResponse,
    PurchaseVerifyRequest,
    PurchaseVerifyResponse,
    RewardedAdRequest,
    RewardedAdResponse,
    TemplateUnlockRequest,
    TemplateUnlockResponse,
    UnlockedTemplatesResponse,
)
from app.services.play_billing_service import PlayBillingService
from app.services.rewarded_ad_service import RewardedAdService
from app.services.shop_catalog_service import ShopCatalogService
from app.services.template_unlock_service import TemplateUnlockService
from app.services.wallet_service import WalletService

router = APIRouter(dependencies=[Depends(rate_limit)])
catalog_service = ShopCatalogService()
play_billing_service = PlayBillingService()
rewarded_ad_service = RewardedAdService()
template_unlock_service = TemplateUnlockService()
wallet_service = WalletService()


def _uid(user: Dict[str, str]) -> str:
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return uid


@router.get("/catalog", response_model=CatalogResponse)
async def get_shop_catalog(_user=Depends(verify_token)):
    return catalog_service.get_grouped_catalog()


@router.post("/purchases/verify-play", response_model=PurchaseVerifyResponse)
async def verify_play_purchase(req: PurchaseVerifyRequest, user=Depends(verify_token)):
    return await play_billing_service.verify_and_grant(_uid(user), req)


@router.post("/rewards/rewarded-ad", response_model=RewardedAdResponse)
async def claim_rewarded_ad(req: RewardedAdRequest, user=Depends(verify_token)):
    return rewarded_ad_service.grant_reward(_uid(user), req)


@router.post("/templates/unlock", response_model=TemplateUnlockResponse)
async def unlock_template(req: TemplateUnlockRequest, user=Depends(verify_token)):
    return template_unlock_service.unlock(_uid(user), req)


@router.get("/templates/unlocked", response_model=UnlockedTemplatesResponse)
async def get_unlocked_templates(user=Depends(verify_token)):
    return UnlockedTemplatesResponse(unlocked_templates=wallet_service.list_unlocked_templates(_uid(user)))
