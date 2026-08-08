from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import HTTPException

from app.schemas.shop_schema import RewardedAdRequest, RewardedAdResponse, RewardedAdMetadata, WalletDirection, WalletReason
from app.services.shop_catalog_service import ShopCatalogService
from app.services.wallet_service import WalletService


class RewardedAdService:
    def __init__(self) -> None:
        self._catalog = ShopCatalogService()
        self._wallets = WalletService()

    def grant_reward(self, uid: str, req: RewardedAdRequest) -> RewardedAdResponse:
        item_id = req.reward_item_id or req.catalog_item_id
        item = self._catalog.get_active_reward_item(item_id)
        if not item:
            raise HTTPException(status_code=404, detail="No active rewarded ad config found")

        metadata = RewardedAdMetadata.model_validate(item.metadata)
        if req.ad_session_id:
            existing_claims = self._wallets.get_daily_reward_claims(uid, item.id)
            for claim in existing_claims:
                if (claim.get("metadata") or {}).get("ad_session_id") == req.ad_session_id:
                    return RewardedAdResponse(
                        success=True,
                        message="Reward already claimed for this ad session",
                        wallet=self._wallets.get_wallet(uid).model_dump(),
                        granted_points=0,
                    )

        daily_claims = self._wallets.get_daily_reward_claims(uid, item.id)
        if len(daily_claims) >= metadata.daily_limit:
            raise HTTPException(status_code=429, detail="Daily rewarded ad limit reached")

        last_claim = self._wallets.get_last_reward_claim(uid, item.id)
        if last_claim and metadata.cooldown_seconds > 0:
            created_at = last_claim.get("created_at")
            if created_at and hasattr(created_at, "timestamp"):
                elapsed = datetime.now(timezone.utc).timestamp() - created_at.timestamp()
                if elapsed < metadata.cooldown_seconds:
                    remaining = int(metadata.cooldown_seconds - elapsed)
                    raise HTTPException(status_code=429, detail=f"Reward cooldown active. Try again in {remaining} seconds.")

        wallet = self._wallets.apply_transaction(
            uid,
            direction=WalletDirection.credit,
            amount=metadata.reward_points,
            reason=WalletReason.rewarded_ad,
            reference_type="catalog_item",
            reference_id=item.id,
            metadata={
                "ad_session_id": req.ad_session_id,
                "rewarded_event_payload": req.rewarded_event_payload or {},
            },
        )
        return RewardedAdResponse(
            success=True,
            message="Reward granted successfully",
            wallet=wallet.model_dump(),
            granted_points=metadata.reward_points,
        )
