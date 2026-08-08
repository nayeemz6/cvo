from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from app.schemas.shop_schema import TransactionStatus, WalletDirection, WalletReason


class WalletTransactionResponse(BaseModel):
    id: str
    direction: WalletDirection
    amount: int
    reason: WalletReason
    reference_type: Optional[str] = None
    reference_id: Optional[str] = None
    status: TransactionStatus = TransactionStatus.completed
    metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[str] = None


class WalletResponse(BaseModel):
    points_balance: int = 0
    unlocked_templates: List[str] = Field(default_factory=list)
    recent_transactions: List[WalletTransactionResponse] = Field(default_factory=list)
    updated_at: Optional[str] = None
