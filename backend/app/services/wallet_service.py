from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from firebase_admin import firestore

from app.core.firebase import get_firestore
from app.schemas.shop_schema import TransactionStatus, WalletDirection, WalletReason
from app.schemas.wallet_schema import WalletResponse, WalletTransactionResponse


def _iso(value: Any) -> Optional[str]:
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except Exception:
            return None
    return None


class WalletService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._wallets = self._db.collection("wallets")
        self._ledger = self._db.collection("wallet_transactions")
        self._entitlements = self._db.collection("template_unlock_entitlements")
        self._users = self._db.collection("users")

    def _wallet_ref(self, uid: str):
        return self._wallets.document(uid)

    def _user_ref(self, uid: str):
        return self._users.document(uid)

    def _entitlement_ref(self, uid: str, template_id: str):
        return self._entitlements.document(f"{uid}_{template_id}")

    def _bootstrap_wallet(self, uid: str) -> Dict[str, Any]:
        wallet_snapshot = self._wallet_ref(uid).get()
        if wallet_snapshot.exists:
            return wallet_snapshot.to_dict() or {}

        user_snapshot = self._user_ref(uid).get()
        user_data = user_snapshot.to_dict() or {}
        points = int(user_data.get("points") or 0)
        payload = {
            "user_id": uid,
            "points_balance": max(0, points),
            "created_at": firestore.SERVER_TIMESTAMP,
            "updated_at": firestore.SERVER_TIMESTAMP,
        }
        self._wallet_ref(uid).set(payload, merge=True)

        purchased_templates = user_data.get("purchasedTemplates") or []
        for template_id in purchased_templates:
            if template_id == "default":
                continue
            self._entitlement_ref(uid, template_id).set(
                {
                    "id": f"{uid}_{template_id}",
                    "user_id": uid,
                    "template_id": template_id,
                    "unlocked_via": "legacy",
                    "source_catalog_item_id": None,
                    "cost_points": 0,
                    "unlocked_at": firestore.SERVER_TIMESTAMP,
                },
                merge=True,
            )
        return payload

    def _serialize_ledger(self, snapshot) -> WalletTransactionResponse:
        data = snapshot.to_dict() or {}
        return WalletTransactionResponse(
            id=snapshot.id,
            direction=data.get("direction", WalletDirection.credit.value),
            amount=int(data.get("amount") or 0),
            reason=data.get("reason", WalletReason.admin_adjustment.value),
            reference_type=data.get("reference_type"),
            reference_id=data.get("reference_id"),
            status=data.get("status", TransactionStatus.completed.value),
            metadata=data.get("metadata") or {},
            created_at=_iso(data.get("created_at")),
        )

    def list_unlocked_templates(self, uid: str) -> List[str]:
        self._bootstrap_wallet(uid)
        items = ["default"]
        for snapshot in self._entitlements.where("user_id", "==", uid).stream():
            template_id = (snapshot.to_dict() or {}).get("template_id")
            if template_id and template_id not in items:
                items.append(template_id)
        return items

    def get_wallet(self, uid: str, include_recent_transactions: bool = True) -> WalletResponse:
        wallet = self._bootstrap_wallet(uid)
        snapshot = self._wallet_ref(uid).get()
        if snapshot.exists:
            wallet = snapshot.to_dict() or wallet
        recent_transactions: List[WalletTransactionResponse] = []
        if include_recent_transactions:
            query = self._ledger.where("user_id", "==", uid)
            items = [self._serialize_ledger(item) for item in query.stream()]
            items.sort(key=lambda item: item.created_at or "", reverse=True)
            recent_transactions = items[:10]
        return WalletResponse(
            points_balance=int(wallet.get("points_balance") or 0),
            unlocked_templates=self.list_unlocked_templates(uid),
            recent_transactions=recent_transactions,
            updated_at=_iso(wallet.get("updated_at")),
        )

    def apply_transaction(
        self,
        uid: str,
        *,
        direction: WalletDirection,
        amount: int,
        reason: WalletReason,
        reference_type: Optional[str] = None,
        reference_id: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        status: TransactionStatus = TransactionStatus.completed,
    ) -> WalletResponse:
        if amount <= 0:
            raise HTTPException(status_code=422, detail="Amount must be greater than zero")
        self._bootstrap_wallet(uid)
        wallet_ref = self._wallet_ref(uid)
        user_ref = self._user_ref(uid)
        ledger_ref = self._ledger.document()

        @firestore.transactional
        def txn(transaction):
            wallet_snapshot = wallet_ref.get(transaction=transaction)
            wallet_data = wallet_snapshot.to_dict() or {}
            current_balance = int(wallet_data.get("points_balance") or 0)
            delta = amount if direction == WalletDirection.credit else -amount
            next_balance = current_balance + delta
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
                },
                merge=True,
            )
            transaction.set(
                ledger_ref,
                {
                    "id": ledger_ref.id,
                    "user_id": uid,
                    "direction": direction.value,
                    "amount": amount,
                    "reason": reason.value,
                    "reference_type": reference_type,
                    "reference_id": reference_id,
                    "status": status.value,
                    "metadata": metadata or {},
                    "created_at": firestore.SERVER_TIMESTAMP,
                },
            )

        txn(self._db.transaction())
        return self.get_wallet(uid)

    def spend_feature_points(self, uid: str, amount: int, feature_key: str, metadata: Optional[Dict[str, Any]] = None) -> WalletResponse:
        return self.apply_transaction(
            uid,
            direction=WalletDirection.debit,
            amount=amount,
            reason=WalletReason.feature_use,
            reference_type="feature",
            reference_id=feature_key,
            metadata=metadata or {},
        )

    def ensure_template_entitlement(
        self,
        uid: str,
        *,
        template_id: str,
        unlocked_via: str,
        source_catalog_item_id: Optional[str],
        cost_points: int,
    ) -> Dict[str, Any]:
        ref = self._entitlement_ref(uid, template_id)
        snapshot = ref.get()
        if snapshot.exists:
            return snapshot.to_dict() or {}
        payload = {
            "id": ref.id,
            "user_id": uid,
            "template_id": template_id,
            "unlocked_via": unlocked_via,
            "source_catalog_item_id": source_catalog_item_id,
            "cost_points": cost_points,
            "unlocked_at": firestore.SERVER_TIMESTAMP,
        }
        ref.set(payload, merge=True)
        self._user_ref(uid).set(
            {
                "purchasedTemplates": firestore.ArrayUnion([template_id]),
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        return ref.get().to_dict() or payload

    def get_daily_reward_claims(self, uid: str, item_id: str, now: Optional[datetime] = None) -> List[Dict[str, Any]]:
        now = now or datetime.now(timezone.utc)
        day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        query = (
            self._ledger.where("user_id", "==", uid)
            .where("reason", "==", WalletReason.rewarded_ad.value)
            .where("reference_id", "==", item_id)
        )
        claims = [snapshot.to_dict() or {} for snapshot in query.stream()]
        return [
            claim for claim in claims
            if claim.get("created_at") and hasattr(claim.get("created_at"), "timestamp") and claim["created_at"] >= day_start
        ]

    def get_last_reward_claim(self, uid: str, item_id: str) -> Optional[Dict[str, Any]]:
        query = (
            self._ledger.where("user_id", "==", uid)
            .where("reason", "==", WalletReason.rewarded_ad.value)
            .where("reference_id", "==", item_id)
        )
        snapshots = [snapshot.to_dict() or {} for snapshot in query.stream()]
        snapshots = [
            snapshot for snapshot in snapshots
            if snapshot.get("created_at") and hasattr(snapshot.get("created_at"), "timestamp")
        ]
        if not snapshots:
            return None
        snapshots.sort(key=lambda snapshot: snapshot["created_at"].timestamp(), reverse=True)
        return snapshots[0]
