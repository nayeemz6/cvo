from __future__ import annotations

from typing import Dict

from fastapi import APIRouter, Depends, HTTPException

from app.core.security import rate_limit, verify_token
from app.schemas.shop_schema import FeatureSpendRequest, FeatureSpendResponse
from app.schemas.wallet_schema import WalletResponse
from app.services.wallet_service import WalletService

router = APIRouter(dependencies=[Depends(rate_limit)])
wallet_service = WalletService()


def _uid(user: Dict[str, str]) -> str:
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return uid


@router.get("", response_model=WalletResponse)
async def get_wallet(user=Depends(verify_token)):
    return wallet_service.get_wallet(_uid(user))


@router.post("/spend", response_model=FeatureSpendResponse)
async def spend_wallet_points(req: FeatureSpendRequest, user=Depends(verify_token)):
    wallet = wallet_service.spend_feature_points(_uid(user), req.amount, req.feature_key, req.metadata)
    return FeatureSpendResponse(success=True, message="Points spent successfully", wallet=wallet.model_dump())
