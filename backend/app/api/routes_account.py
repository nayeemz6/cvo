from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import rate_limit, verify_token
from app.schemas.account_schema import DeleteAccountEnvelope
from app.services.account_service import AccountService


router = APIRouter()
service = AccountService()


@router.delete("", response_model=DeleteAccountEnvelope, dependencies=[Depends(rate_limit)])
async def delete_my_account(user=Depends(verify_token)):
    return service.delete_account(user.get("uid") or "")
