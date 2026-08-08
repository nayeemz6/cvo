from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException
from firebase_admin import firestore

from app.core.config import get_settings
from app.core.firebase import get_firestore
from app.schemas.shop_schema import PurchaseStatus, PurchaseVerifyRequest, PurchaseVerifyResponse, ShopItemType, TransactionStatus, WalletDirection, WalletReason
from app.services.shop_catalog_service import ShopCatalogService
from app.services.wallet_service import WalletService


ANDROID_PUBLISHER_SCOPE = "https://www.googleapis.com/auth/androidpublisher"
logger = logging.getLogger(__name__)


class PlayBillingService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._purchases = self._db.collection("purchase_transactions")
        self._catalog = ShopCatalogService()
        self._wallets = WalletService()

    def _doc_id_for_token(self, purchase_token: str) -> str:
        return hashlib.sha256(purchase_token.encode("utf-8")).hexdigest()

    def _load_service_account_info(self) -> Dict[str, Any]:
        settings = get_settings()
        if settings.google_play_service_account_json:
            return json.loads(settings.google_play_service_account_json)
        if settings.google_play_service_account_path:
            return json.loads(Path(settings.google_play_service_account_path).read_text(encoding="utf-8"))
        raise HTTPException(status_code=503, detail="Explicit Google Play service account credentials are not configured")

    async def _google_access_token(self) -> str:
        try:
            import google.auth
            from google.auth.transport.requests import Request
            from google.oauth2 import service_account
        except Exception as exc:  # pragma: no cover
            raise HTTPException(status_code=503, detail=f"google-auth is required for Play Billing verification: {exc}")

        settings = get_settings()
        credentials = None
        if settings.google_play_service_account_json or settings.google_play_service_account_path:
            credentials = service_account.Credentials.from_service_account_info(
                self._load_service_account_info(),
                scopes=[ANDROID_PUBLISHER_SCOPE],
            )
        else:
            try:
                credentials, _project_id = google.auth.default(scopes=[ANDROID_PUBLISHER_SCOPE])
            except Exception as exc:
                raise HTTPException(
                    status_code=503,
                    detail=(
                        "Google Play verification credentials are not available. "
                        "Configure GOOGLE_PLAY_SERVICE_ACCOUNT_JSON/GOOGLE_PLAY_SERVICE_ACCOUNT_PATH "
                        f"or run with ADC-enabled service account access. {exc}"
                    ),
                )

        credentials.refresh(Request())
        token = getattr(credentials, "token", None)
        if not token:
            raise HTTPException(status_code=503, detail="Unable to obtain Google Play access token")
        return token

    async def _verify_with_google(self, req: PurchaseVerifyRequest) -> Dict[str, Any]:
        settings = get_settings()
        package_name = req.package_name or settings.google_play_package_name
        if not package_name:
            raise HTTPException(status_code=422, detail="package_name is required for Google Play verification")

        access_token = await self._google_access_token()
        url = (
            f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
            f"{package_name}/purchases/products/{req.product_id}/tokens/{req.purchase_token}"
        )
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.get(url, headers={"Authorization": f"Bearer {access_token}"})
        if response.status_code == 404:
            raise HTTPException(status_code=422, detail="Purchase token was not found by Google Play")
        if response.status_code >= 400:
            response_text = response.text.strip()
            logger.error(
                "Google Play purchase verification failed: status=%s package=%s product_id=%s response=%s",
                response.status_code,
                package_name,
                req.product_id,
                response_text[:4000],
            )
            if response.status_code in {401, 403}:
                raise HTTPException(
                    status_code=502,
                    detail="Google Play verification is not authorized. Check Play Console service account access.",
                )
            raise HTTPException(
                status_code=502,
                detail=f"Google Play verification failed with status {response.status_code}",
            )
        return response.json()

    def _purchase_ref(self, purchase_token: str):
        return self._purchases.document(self._doc_id_for_token(purchase_token))

    def _serialize_purchase(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return {
            **data,
            "created_at": data.get("created_at").isoformat() if hasattr(data.get("created_at"), "isoformat") else None,
            "updated_at": data.get("updated_at").isoformat() if hasattr(data.get("updated_at"), "isoformat") else None,
        }

    async def verify_and_grant(self, uid: str, req: PurchaseVerifyRequest) -> PurchaseVerifyResponse:
        item = self._catalog.find_active_points_pack_by_product_id(req.product_id)
        if not item or item.type != ShopItemType.points_pack:
            raise HTTPException(status_code=404, detail="No active points pack found for this product")

        purchase_ref = self._purchase_ref(req.purchase_token)
        existing = purchase_ref.get()
        if existing.exists:
            data = existing.to_dict() or {}
            if data.get("status") == PurchaseStatus.verified.value:
                return PurchaseVerifyResponse(
                    success=True,
                    message="Purchase already verified",
                    wallet=self._wallets.get_wallet(uid).model_dump(),
                    granted_points=int(data.get("points_granted") or 0),
                    purchase_status=PurchaseStatus.duplicate,
                )
            if data.get("user_id") and data.get("user_id") != uid:
                raise HTTPException(status_code=409, detail="This purchase token is already linked to another user")

        verification = await self._verify_with_google(req)
        purchase_state = int(verification.get("purchaseState", 1))
        common_purchase_data = {
            "id": purchase_ref.id,
            "user_id": uid,
            "provider": "google_play",
            "product_id": req.product_id,
            "purchase_token": req.purchase_token,
            "order_id": req.order_id or verification.get("orderId"),
            "package_name": req.package_name or get_settings().google_play_package_name,
            "raw_verification_response": verification,
            "client_purchase_payload": req.purchase_payload,
            "updated_at": firestore.SERVER_TIMESTAMP,
            "created_at": firestore.SERVER_TIMESTAMP,
        }

        if purchase_state == 2:
            purchase_ref.set(
                {
                    **common_purchase_data,
                    "status": PurchaseStatus.pending.value,
                    "points_granted": 0,
                },
                merge=True,
            )
            raise HTTPException(
                status_code=409,
                detail="Purchase is still pending in Google Play. Points will be granted after the payment completes.",
            )
        if purchase_state != 0:
            purchase_ref.set(
                {
                    **common_purchase_data,
                    "status": PurchaseStatus.rejected.value,
                    "points_granted": 0,
                },
                merge=True,
            )
            raise HTTPException(status_code=422, detail="Google Play reported that the purchase is not completed")

        points_amount = int(item.metadata.get("points_amount") or 0)
        self._wallets._bootstrap_wallet(uid)
        wallet_ref = self._wallets._wallet_ref(uid)
        user_ref = self._wallets._user_ref(uid)
        ledger_ref = self._db.collection("wallet_transactions").document()

        @firestore.transactional
        def txn(transaction):
            current = purchase_ref.get(transaction=transaction)
            current_data = current.to_dict() or {}
            if current.exists and current_data.get("status") == PurchaseStatus.verified.value:
                return False
            wallet_snapshot = wallet_ref.get(transaction=transaction)
            wallet_data = wallet_snapshot.to_dict() or {}
            current_balance = int(wallet_data.get("points_balance") or 0)
            next_balance = current_balance + points_amount
            transaction.set(
                purchase_ref,
                {
                    **common_purchase_data,
                    "status": PurchaseStatus.verified.value,
                    "points_granted": points_amount,
                    "created_at": current_data.get("created_at") or firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
            transaction.set(
                wallet_ref,
                {
                    "user_id": uid,
                    "points_balance": next_balance,
                    "created_at": wallet_data.get("created_at") or firestore.SERVER_TIMESTAMP,
                    "updated_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
            transaction.set(
                user_ref,
                {
                    "points": next_balance,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
            transaction.set(
                ledger_ref,
                {
                    "id": ledger_ref.id,
                    "user_id": uid,
                    "direction": WalletDirection.credit.value,
                    "amount": points_amount,
                    "reason": WalletReason.play_purchase.value,
                    "reference_type": "purchase_transaction",
                    "reference_id": purchase_ref.id,
                    "status": TransactionStatus.completed.value,
                    "metadata": {
                        "product_id": req.product_id,
                        "order_id": req.order_id or verification.get("orderId"),
                    },
                    "created_at": firestore.SERVER_TIMESTAMP,
                },
            )
            return True

        changed = txn(self._db.transaction())
        if changed:
            wallet = self._wallets.get_wallet(uid)
            return PurchaseVerifyResponse(
                success=True,
                message="Points granted successfully",
                wallet=wallet.model_dump(),
                granted_points=points_amount,
                purchase_status=PurchaseStatus.verified,
            )

        current = purchase_ref.get().to_dict() or {}
        return PurchaseVerifyResponse(
            success=True,
            message="Purchase already verified",
            wallet=self._wallets.get_wallet(uid).model_dump(),
            granted_points=int(current.get("points_granted") or 0),
            purchase_status=PurchaseStatus.duplicate,
        )
