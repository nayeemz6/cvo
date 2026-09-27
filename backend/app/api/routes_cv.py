from __future__ import annotations
import os
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import HTMLResponse, Response
from firebase_admin import firestore
from app.core.security import rate_limit, verify_token
from app.core.client_access import is_website_request
from app.schemas.cv_analysis_schema import (
    AnalyzeJobFitRequest,
    AnalyzeJobFitResponse,
    NormalizedCV,
)
from app.schemas.cv_rewrite_schema import (
    ApplyRewritesRequest,
    ApplyRewritesResponse,
    RewriteSectionsRequest,
    RewriteSectionsResponse,
    SaveOptimizeStateRequest,
)
from app.services.cv_assembler import apply_rewrites_to_cv
from app.services.cv_analysis_parser import normalize_cv_input
from app.services.cv_extractor import extract_text
from app.services.cv_history_repository import OptimizeCVHistoryRepository
from app.services.cv_rewrite_service import CVRewriteService
from app.services.build_cv_preview_service import build_preview_data_from_normalized_cv, render_preview_html
from app.services.feature_pricing_service import FeaturePricingService
from app.services.premium_access_service import PremiumAccessService
from app.services.job_fit_analyzer import analyze_job_fit
from app.services.job_requirement_extractor import extract_job_requirements
from app.services.wallet_service import WalletService
from app.services.tool_usage_service import ToolUsageService

router = APIRouter()
rewrite_service = CVRewriteService()
history_repo = OptimizeCVHistoryRepository()
wallet_service = WalletService()
feature_pricing_service = FeaturePricingService()
premium_access_service = PremiumAccessService()


def _load_weasyprint_html():
    gtk_bin = r"C:\Program Files\GTK3-Runtime Win64\bin"
    if os.name == "nt" and os.path.isdir(gtk_bin):
        os.environ["PATH"] = f"{gtk_bin};{os.environ.get('PATH', '')}"
        add_dll_directory = getattr(os, "add_dll_directory", None)
        if callable(add_dll_directory):
            try:
                add_dll_directory(gtk_bin)
            except OSError:
                pass

    try:
        from weasyprint import HTML  # type: ignore
        return HTML
    except Exception:
        return None

def _analysis_structured_payload(payload: object) -> dict:
    if payload is None:
        return {}
    if hasattr(payload, "model_dump"):
        return payload.model_dump()
    if isinstance(payload, dict):
        return payload
    raise HTTPException(status_code=400, detail="structured_cv must be a JSON object")


def _history_payload(value: object | None):
    if value is None:
        return None
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")
    if isinstance(value, list):
        return [_history_payload(item) for item in value]
    if isinstance(value, dict):
        return {key: _history_payload(item) for key, item in value.items()}
    return value

@router.post("/extract-text")
async def extract_cv_text_endpoint(
    file: UploadFile = File(...),
    _=Depends(rate_limit),
    _user=Depends(verify_token),
):
    from app.core.config import get_settings
    settings = get_settings()
    text, ext = await extract_text(file, settings.max_upload_mb)
    if not text:
        raise HTTPException(status_code=422, detail="Could not extract text from the uploaded file")
    return {
        "raw_text": text,
        "file_name": file.filename,
        "file_type": ext,
    }

def _run_job_fit_analysis(
    req: AnalyzeJobFitRequest,
    request: Request,
    user: dict,
    tool: str,
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    premium_access_service.require_tool_access(uid, tool)

    normalized_cv = normalize_cv_input(
        raw_cv_text=req.raw_cv_text,
        structured_cv=_analysis_structured_payload(req.structured_cv) if req.structured_cv else None,
    )
    pricing = feature_pricing_service.get_settings()
    job_analysis = extract_job_requirements(req.job_description, req.target_role)
    response = analyze_job_fit(normalized_cv, job_analysis, req.options)
    if pricing.optimize_analysis_cost > 0 and not premium_access_service.is_premium(uid) and not is_website_request(request):
        try:
            wallet_service.spend_feature_points(
                uid,
                pricing.optimize_analysis_cost,
                "cv_optimize_analysis",
                {"target_role": req.target_role},
            )
        except HTTPException as exc:
            if exc.status_code == 409:
                raise HTTPException(status_code=409, detail=f"You need {pricing.optimize_analysis_cost} points.")
            raise

    if tool == "atsChecker":
        return response

    history_repo.upsert(
        uid,
        {
            "raw_text": req.raw_cv_text,
            "structured_cv": _analysis_structured_payload(req.structured_cv) if req.structured_cv else None,
            "job_description": req.job_description,
            "analysis_result": _history_payload(response),
            "selected_suggestion_ids": [],
            "rewrite_candidates": [],
            "accepted_rewrite_ids": [],
            "rejected_rewrite_ids": [],
            "edited_rewrites": {},
            "final_structured_cv": firestore.DELETE_FIELD,
            "final_render_text": firestore.DELETE_FIELD,
            "applied_rewrite_ids": [],
            "final_template_id": "default",
        },
    )
    return response


@router.post("/analyze-job-fit", response_model=AnalyzeJobFitResponse)
async def analyze_job_fit_endpoint(
    req: AnalyzeJobFitRequest,
    request: Request,
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    with ToolUsageService().use(user["uid"], "cvOptimizer", is_website_request(request)):
        return _run_job_fit_analysis(req, request, user, "cvOptimizer")


@router.post("/analyze-ats-fit", response_model=AnalyzeJobFitResponse)
async def analyze_ats_fit_endpoint(
    req: AnalyzeJobFitRequest,
    request: Request,
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    with ToolUsageService().use(user["uid"], "atsChecker", is_website_request(request)):
        return _run_job_fit_analysis(req, request, user, "atsChecker")


@router.post("/rewrite-sections", response_model=RewriteSectionsResponse)
async def rewrite_sections_endpoint(
    req: RewriteSectionsRequest,
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    premium_access_service.require_tool_access(uid, "cvOptimizer")
    response = await rewrite_service.rewrite_sections(req)
    if uid:
        history_repo.upsert(
            uid,
            {
                "rewrite_candidates": _history_payload(response.rewrites),
                "selected_suggestion_ids": list(req.selected_suggestion_ids or []),
                "accepted_rewrite_ids": [],
                "rejected_rewrite_ids": [],
                "edited_rewrites": {
                    item.rewrite_id: item.rewritten
                    for item in response.rewrites
                    if item.status.value == "success" and item.rewritten
                },
            },
        )
    return response


@router.post("/apply-rewrites", response_model=ApplyRewritesResponse)
async def apply_rewrites_endpoint(
    req: ApplyRewritesRequest,
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    premium_access_service.require_tool_access(uid, "cvOptimizer")
    response = apply_rewrites_to_cv(req.normalized_cv, req.accepted_rewrites)
    if uid:
        history_repo.upsert(
            uid,
            {
                "final_structured_cv": _history_payload(response.final_structured_cv),
                "final_render_text": response.final_render_text,
                "applied_rewrite_ids": list(response.applied_rewrite_ids),
                "accepted_rewrite_ids": [item.rewrite_id for item in req.accepted_rewrites],
                "edited_rewrites": {
                    item.rewrite_id: item.rewritten
                    for item in req.accepted_rewrites
                    if item.rewritten
                },
            },
        )
    return response


@router.post("/save-optimize-state")
async def save_optimize_state(
    req: SaveOptimizeStateRequest,
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    history_repo.upsert(
        uid,
        {
            "selected_suggestion_ids": list(req.selected_suggestion_ids or []),
            "accepted_rewrite_ids": list(req.accepted_rewrite_ids or []),
            "rejected_rewrite_ids": list(req.rejected_rewrite_ids or []),
            "edited_rewrites": dict(req.edited_rewrites or {}),
            **({"final_template_id": req.final_template_id} if req.final_template_id else {}),
        },
    )
    return {"success": True}


@router.get("/final-preview-html", response_class=HTMLResponse)
async def final_preview_html(
    template_id: Optional[str] = Query(default="default"),
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    data = history_repo.get_for_user(uid) or {}
    final_structured_cv = data.get("final_structured_cv")
    if not final_structured_cv:
        raise HTTPException(status_code=404, detail="No final optimized CV has been applied yet.")
    preview_data = build_preview_data_from_normalized_cv(final_structured_cv, template_id=template_id or "default")
    html = render_preview_html(preview_data, template_id or "default")
    return HTMLResponse(content=html)


@router.get("/final-export/pdf")
async def final_export_pdf(
    request: Request,
    template_id: Optional[str] = Query(default="default"),
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    data = history_repo.get_for_user(uid) or {}
    final_structured_cv = data.get("final_structured_cv")
    if not final_structured_cv:
        raise HTTPException(status_code=404, detail="No final optimized CV has been applied yet.")
    HTML = _load_weasyprint_html()
    if HTML is None:
        raise HTTPException(status_code=503, detail="PDF export is unavailable. Install WeasyPrint on the backend.")
    preview_data = build_preview_data_from_normalized_cv(final_structured_cv, template_id=template_id or "default")
    html = render_preview_html(preview_data, template_id or "default")
    pricing = feature_pricing_service.get_settings()
    try:
        pdf_bytes = HTML(string=html).write_pdf()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to generate PDF: {exc}")
    if pricing.optimize_pdf_export_cost > 0 and not premium_access_service.is_premium(uid) and not is_website_request(request):
        try:
            wallet_service.spend_feature_points(
                uid,
                pricing.optimize_pdf_export_cost,
                "cv_optimize_pdf_export",
                {"template_id": template_id or "default"},
            )
        except HTTPException as exc:
            if exc.status_code == 409:
                raise HTTPException(status_code=409, detail=f"You need {pricing.optimize_pdf_export_cost} points.")
            raise
    filename = f"{(preview_data.get('personal_info') or {}).get('full_name') or 'optimized-cv'}.pdf"
    safe_filename = filename.replace("/", "-").replace("\\", "-")
    headers = {"Content-Disposition": f'attachment; filename="{safe_filename}"'}
    history_repo.upsert(uid, {"final_template_id": template_id or "default"})
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)

@router.get("/history")
async def cv_history(_=Depends(rate_limit), user=Depends(verify_token)):
    try:
        return {"items": history_repo.list_history(user.get("uid"))}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.delete("/history")
async def clear_cv_history_state(_=Depends(rate_limit), user=Depends(verify_token)):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        history_repo.clear_optimize_state(uid)
        return {"success": True}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
