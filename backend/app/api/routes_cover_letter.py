import os

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, Response
from app.core.client_access import is_website_request
from app.core.security import rate_limit, verify_token
from app.schemas.cv_schema import CoverLetterExportRequest, CoverLetterRequest
from app.schemas.response_schema import CoverLetterResponse
from app.services.cover_letter_history_repository import CoverLetterHistoryRepository
from app.services.cover_letter_generator import generate_cover_letter
from app.services.cover_letter_preview_service import normalize_cover_letter_template_id, render_cover_letter_html
from app.services.feature_pricing_service import FeaturePricingService
from app.services.job_requirement_extractor import extract_job_requirements
from app.services.premium_access_service import PremiumAccessService
from app.services.wallet_service import WalletService
from app.services.tool_usage_service import ToolUsageService

router = APIRouter()
history_repo = CoverLetterHistoryRepository()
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


@router.post("/generate", response_model=CoverLetterResponse)
async def generate(req: CoverLetterRequest, request: Request, _=Depends(rate_limit), user=Depends(verify_token)):
    with ToolUsageService().use(user["uid"], "coverLetter", is_website_request(request)):
        return await _generate(req, request, user)


async def _generate(req: CoverLetterRequest, request: Request, user: dict):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    premium_access_service.require_tool_access(uid, "coverLetter")
    pricing = feature_pricing_service.get_settings()

    job_analysis = extract_job_requirements(req.job_description, None)
    requirement_context = "\n".join([
        f"Responsibilities: {', '.join(item.value for item in job_analysis.responsibilities[:5])}" if job_analysis.responsibilities else "",
        f"Required Skills: {', '.join(item.value for item in job_analysis.required_skills[:8])}" if job_analysis.required_skills else "",
        f"Preferred Skills: {', '.join(item.value for item in job_analysis.preferred_skills[:5])}" if job_analysis.preferred_skills else "",
    ]).strip()
    text = await generate_cover_letter(
        req.cv_text,
        req.job_description,
        req.tone,
        req.full_name,
        length=req.length,
        target_role=job_analysis.target_role_title,
        company_name=job_analysis.company_name,
        requirement_context=requirement_context,
    )
    generated_at = None
    history_id = None
    if pricing.cover_letter_generation_cost > 0 and not premium_access_service.is_premium(uid) and not is_website_request(request):
        try:
            wallet_service.spend_feature_points(
                uid,
                pricing.cover_letter_generation_cost,
                "cover_letter_generate",
                {
                    "tone": req.tone,
                    "length": req.length,
                    "target_role": job_analysis.target_role_title,
                    "company_name": job_analysis.company_name,
                },
            )
        except HTTPException as exc:
            if exc.status_code == 409:
                raise HTTPException(status_code=409, detail=f"You need {pricing.cover_letter_generation_cost} points.")
            raise

    item = history_repo.add_for_user(
        uid,
        source_type="generated",
        job_description=req.job_description,
        tone=req.tone,
        length=req.length,
        cover_letter=text,
        target_role=job_analysis.target_role_title,
        company_name=job_analysis.company_name,
        full_name=req.full_name,
    )
    history_id = item.get("id")
    generated_at = item.get("created_at")
    return CoverLetterResponse(
        id=history_id,
        cover_letter=text,
        target_role=job_analysis.target_role_title,
        company_name=job_analysis.company_name,
        generated_at=generated_at,
    )


@router.get("/history")
async def history(_=Depends(rate_limit), user=Depends(verify_token)):
    uid = user.get("uid")
    return {"items": history_repo.list_for_user(uid) if uid else []}


@router.delete("/history/{item_id}")
async def delete_history_item(item_id: str, _=Depends(rate_limit), user=Depends(verify_token)):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    deleted = history_repo.delete_for_user(uid, item_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="History item not found")
    return {"success": True}


@router.get("/history/{item_id}/preview-html", response_class=HTMLResponse)
async def preview_history_item_html(
    item_id: str,
    template_id: str = Query(default="default"),
    _=Depends(rate_limit),
    user=Depends(verify_token),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    item = history_repo.get_item_for_user(uid, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="History item not found")
    html = render_cover_letter_html(item, normalize_cover_letter_template_id(template_id))
    return HTMLResponse(content=html)


@router.post("/history/{item_id}/export/pdf")
async def export_history_item_pdf(item_id: str, req: CoverLetterExportRequest, request: Request, _=Depends(rate_limit), user=Depends(verify_token)):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    pricing = feature_pricing_service.get_settings()
    item = history_repo.get_item_for_user(uid, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="History item not found")
    HTML = _load_weasyprint_html()
    if HTML is None:
        raise HTTPException(status_code=503, detail="PDF export is unavailable. Install WeasyPrint on the backend.")
    html = render_cover_letter_html(item, normalize_cover_letter_template_id(req.template_id))
    try:
        pdf_bytes = HTML(string=html).write_pdf()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to generate PDF: {exc}")
    if pricing.cover_letter_pdf_export_cost > 0 and not premium_access_service.is_premium(uid) and not is_website_request(request):
        try:
            wallet_service.spend_feature_points(
                uid,
                pricing.cover_letter_pdf_export_cost,
                "cover_letter_pdf_export",
                {"history_item_id": item_id, "template_id": req.template_id},
            )
        except HTTPException as exc:
            if exc.status_code == 409:
                raise HTTPException(status_code=409, detail=f"You need {pricing.cover_letter_pdf_export_cost} points.")
            raise
    role_slug = (item.get("target_role") or "cover-letter").strip().lower().replace(" ", "-")
    headers = {"Content-Disposition": f'attachment; filename="{role_slug}.pdf"'}
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)
