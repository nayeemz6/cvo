from __future__ import annotations

from typing import Any, Dict

from pydantic import BaseModel, Field


class DeleteAccountData(BaseModel):
    deleted: bool = True


class DeleteAccountEnvelope(BaseModel):
    success: bool = True
    data: DeleteAccountData = Field(default_factory=DeleteAccountData)
    error: str | None = None
    meta: Dict[str, Any] = Field(default_factory=dict)
