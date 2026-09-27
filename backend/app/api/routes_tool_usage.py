from typing import Literal

from fastapi import APIRouter, Depends

from app.core.security import rate_limit, verify_token
from app.services.tool_usage_service import ToolUsageService

router = APIRouter(dependencies=[Depends(rate_limit)])


@router.get("/{tool}")
def status(tool: Literal["cvOptimizer", "atsChecker", "coverLetter"], user=Depends(verify_token)):
    return ToolUsageService().status(user["uid"], tool)
