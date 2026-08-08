from __future__ import annotations

from fastapi import HTTPException
from firebase_admin import firestore

from app.schemas.shop_schema import TemplateUnlockMetadata, TemplateUnlockRequest, TemplateUnlockResponse, TemplateUnlockState, TransactionStatus, WalletDirection, WalletReason
from app.services.premium_access_service import PremiumAccessService
from app.services.shop_catalog_service import ShopCatalogService
from app.services.wallet_service import WalletService


class TemplateUnlockService:
    def __init__(self) -> None:
        self._catalog = ShopCatalogService()
        self._wallets = WalletService()
        self._premium = PremiumAccessService()

    def unlock(self, uid: str, req: TemplateUnlockRequest) -> TemplateUnlockResponse:
        item = None
        if req.catalog_item_id:
            item = self._catalog.get_active_item(req.catalog_item_id)
        elif req.template_id:
            item = self._catalog.find_active_template_item(req.template_id)
        if not item:
            raise HTTPException(status_code=404, detail="No active template unlock item found")

        metadata = TemplateUnlockMetadata.model_validate(item.metadata)
        unlocked = self._wallets.list_unlocked_templates(uid)
        if metadata.template_id in unlocked:
            wallet = self._wallets.get_wallet(uid)
            return TemplateUnlockResponse(
                success=True,
                message="Template already unlocked",
                wallet=wallet.model_dump(),
                unlock=TemplateUnlockState(
                    template_id=metadata.template_id,
                    unlocked=True,
                    cost_points=metadata.cost_points,
                ),
            )

        if self._premium.is_premium(uid):
            entitlement = self._wallets.ensure_template_entitlement(
                uid,
                template_id=metadata.template_id,
                unlocked_via="premium",
                source_catalog_item_id=item.id,
                cost_points=0,
            )
            wallet = self._wallets.get_wallet(uid)
            return TemplateUnlockResponse(
                success=True,
                message="Template unlocked",
                wallet=wallet.model_dump(),
                unlock=TemplateUnlockState(
                    template_id=metadata.template_id,
                    unlocked=True,
                    unlocked_at=(entitlement.get("unlocked_at").isoformat() if hasattr(entitlement.get("unlocked_at"), "isoformat") else None),
                    cost_points=0,
                ),
            )

        self._wallets._bootstrap_wallet(uid)
        wallet_ref = self._wallets._wallet_ref(uid)
        user_ref = self._wallets._user_ref(uid)
        entitlement_ref = self._wallets._entitlement_ref(uid, metadata.template_id)
        ledger_ref = self._wallets._ledger.document()

        @firestore.transactional
        def txn(transaction):
            entitlement_snapshot = entitlement_ref.get(transaction=transaction)
            if entitlement_snapshot.exists:
                return
            wallet_snapshot = wallet_ref.get(transaction=transaction)
            wallet_data = wallet_snapshot.to_dict() or {}
            current_balance = int(wallet_data.get("points_balance") or 0)
            next_balance = current_balance - metadata.cost_points
            if next_balance < 0:
                raise HTTPException(status_code=409, detail="Insufficient wallet balance")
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
                    "purchasedTemplates": firestore.ArrayUnion([metadata.template_id]),
                },
                merge=True,
            )
            transaction.set(
                ledger_ref,
                {
                    "id": ledger_ref.id,
                    "user_id": uid,
                    "direction": WalletDirection.debit.value,
                    "amount": metadata.cost_points,
                    "reason": WalletReason.template_unlock.value,
                    "reference_type": "catalog_item",
                    "reference_id": item.id,
                    "status": TransactionStatus.completed.value,
                    "metadata": {"template_id": metadata.template_id},
                    "created_at": firestore.SERVER_TIMESTAMP,
                },
            )
            transaction.set(
                entitlement_ref,
                {
                    "id": entitlement_ref.id,
                    "user_id": uid,
                    "template_id": metadata.template_id,
                    "unlocked_via": "points",
                    "source_catalog_item_id": item.id,
                    "cost_points": metadata.cost_points,
                    "unlocked_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )

        txn(self._wallets._db.transaction())
        entitlement = entitlement_ref.get().to_dict() or {}
        wallet = self._wallets.get_wallet(uid)
        return TemplateUnlockResponse(
            success=True,
            message="Template unlocked",
            wallet=wallet.model_dump(),
            unlock=TemplateUnlockState(
                template_id=metadata.template_id,
                unlocked=True,
                unlocked_at=(entitlement.get("unlocked_at").isoformat() if hasattr(entitlement.get("unlocked_at"), "isoformat") else None),
                cost_points=metadata.cost_points,
            ),
        )
