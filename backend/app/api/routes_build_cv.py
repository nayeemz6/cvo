from __future__ import annotations
import os
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import HTMLResponse, Response
from app.core.config import get_settings
from app.core.client_access import is_website_request
from app.core.security import rate_limit, verify_token
from app.schemas.build_cv_schema import (
    AdditionalSectionCreateRequest,
    AdditionalSectionUpdateRequest,
    AIDetectGapsRequest,
    AIGenerateSummaryRequest,
    AIGenerateSuggestionRequest,
    AIReviewRequest,
    AIRewriteExperienceRequest,
    AISuggestSkillsRequest,
    AITargetRoleRequest,
    BuildCVCreateRequest,
    BuildCVEnvelopeResponse,
    BuildCVReplaceRequest,
    CertificationCreateRequest,
    CertificationUpdateRequest,
    EducationCreateRequest,
    EducationUpdateRequest,
    PersonalInfoUpdateRequest,
    PreferencesUpdateRequest,
    ProjectCreateRequest,
    ProjectUpdateRequest,
    SkillsUpdateRequest,
    TargetUpdateRequest,
    TemplateId,
    WorkExperienceCreateRequest,
    WorkExperienceUpdateRequest,
)
from app.services.build_cv_ai_service import BuildCVAIService
from app.services.build_cv_import_service import build_build_cv_import_payload
from app.services.build_cv_preview_service import build_preview_data, build_sample_preview_data, render_preview_html, render_preview_html_compact
from app.services.feature_pricing_service import FeaturePricingService
from app.services.premium_access_service import PremiumAccessService
from app.services.build_cv_repository import BuildCVRepository
from app.services.cv_analysis_parser import normalize_cv_input
from app.services.cv_extractor import extract_text
from app.services.wallet_service import WalletService
from app.utils.build_cv_helpers import generate_section_id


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

router = APIRouter(dependencies=[Depends(rate_limit)])
repo = BuildCVRepository()
ai_service = BuildCVAIService()
feature_pricing_service = FeaturePricingService()
wallet_service = WalletService()
premium_access_service = PremiumAccessService()


def _uid(user: Dict[str, Any]) -> str:
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return uid


def _ok(message: str, data: Any = None) -> Dict[str, Any]:
    return {"success": True, "message": message, "data": data}


def _deep_merge_dicts(base: Dict[str, Any], override: Dict[str, Any]) -> Dict[str, Any]:
    merged = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge_dicts(merged[key], value)
        else:
            merged[key] = value
    return merged


def _apply_suggestion_to_cv(
    uid: str,
    cv_id: str,
    req: AIGenerateSuggestionRequest,
    ai_result: Dict[str, Any],
):
    if not req.save_to_cv:
        return None

    save_field = (req.save_field or "").strip()
    items = ai_result.get("items") or []
    content = str(ai_result.get("content") or "").strip()

    if save_field == "skills":
        return repo.patch_fields(uid, cv_id, {"skills": {"skills": items}})

    if save_field == "target.summary":
        payload: Dict[str, Any] = {"summary": content}
        if req.tone:
            payload["tone"] = req.tone.value
        return repo.patch_fields(uid, cv_id, {"target": payload})

    if save_field == "education.details":
        if not req.section_id:
            raise HTTPException(status_code=422, detail="section_id is required to save education details")
        return repo.update_list_item(uid, cv_id, "education", req.section_id, {"details": "\n".join(items) if items else content})

    if save_field == "work_experience.bullets":
        if not req.section_id:
            raise HTTPException(status_code=422, detail="section_id is required to save work experience bullets")
        return repo.update_list_item(uid, cv_id, "work_experience", req.section_id, {"bullets": items})

    if save_field == "projects.description":
        if not req.section_id:
            raise HTTPException(status_code=422, detail="section_id is required to save project description")
        return repo.update_list_item(uid, cv_id, "projects", req.section_id, {"description": content})

    if save_field:
        raise HTTPException(status_code=422, detail=f"Unsupported save_field: {save_field}")

    return None


@router.post("", response_model=BuildCVEnvelopeResponse)
async def create_build_cv(req: BuildCVCreateRequest, user: Dict[str, Any] = Depends(verify_token)):
    created = repo.create(_uid(user), req.model_dump(exclude_none=True))
    return _ok("Build CV created successfully", created)


@router.get("", response_model=BuildCVEnvelopeResponse)
async def list_build_cvs(user: Dict[str, Any] = Depends(verify_token)):
    current = repo.get_current_for_user(_uid(user))
    return _ok("Build CV fetched successfully", current)


@router.get("/template-preview-html", response_class=HTMLResponse)
async def template_preview_html(
    template_id: Optional[TemplateId] = Query(default=TemplateId.default),
    compact: bool = Query(default=False),
):
    data = build_sample_preview_data(template_id.value if template_id else "default")
    html = (
        render_preview_html_compact(data, template_id.value if template_id else None)
        if compact
        else render_preview_html(data, template_id.value if template_id else None)
    )
    return HTMLResponse(content=html)


@router.post("/import", response_model=BuildCVEnvelopeResponse)
async def import_build_cv(
    file: UploadFile = File(...),
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    settings = get_settings()
    raw_text, file_type = await extract_text(file, settings.max_upload_mb)
    if not raw_text:
        raise HTTPException(status_code=422, detail="Could not extract text from the uploaded file")

    normalized_cv = normalize_cv_input(raw_cv_text=raw_text)
    existing = repo.get_current_for_user(uid)
    payload = build_build_cv_import_payload(
        normalized_cv=normalized_cv,
        existing_doc=existing,
        source_filename=file.filename,
        source_file_type=file_type,
    )

    updated = (
        repo.replace(uid, existing["id"], payload)
        if existing and existing.get("id")
        else repo.create(uid, payload)
    )
    return _ok(
        "CV imported successfully",
        {
            "cv": updated,
            "normalized_cv": normalized_cv.model_dump(),
            "file_name": file.filename,
            "file_type": file_type,
        },
    )


@router.get("/{cv_id}", response_model=BuildCVEnvelopeResponse)
async def get_build_cv(cv_id: str, user: Dict[str, Any] = Depends(verify_token)):
    item = repo.get_for_user(_uid(user), cv_id)
    return _ok("Build CV fetched successfully", item)


@router.put("/{cv_id}", response_model=BuildCVEnvelopeResponse)
async def replace_build_cv(cv_id: str, req: BuildCVReplaceRequest, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.replace(_uid(user), cv_id, req.model_dump(exclude_none=True))
    return _ok("Build CV updated successfully", updated)


@router.delete("/{cv_id}", response_model=BuildCVEnvelopeResponse)
async def delete_build_cv(cv_id: str, user: Dict[str, Any] = Depends(verify_token)):
    repo.delete(_uid(user), cv_id)
    return _ok("Build CV deleted successfully", {"id": cv_id})


@router.patch("/{cv_id}/personal-info", response_model=BuildCVEnvelopeResponse)
async def patch_personal_info(cv_id: str, req: PersonalInfoUpdateRequest, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.patch_fields(_uid(user), cv_id, {"personal_info": req.model_dump(exclude_none=True)})
    return _ok("Personal info updated successfully", updated)


@router.patch("/{cv_id}/target", response_model=BuildCVEnvelopeResponse)
async def patch_target(cv_id: str, req: TargetUpdateRequest, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.patch_fields(_uid(user), cv_id, {"target": req.model_dump(exclude_none=True)})
    return _ok("Target section updated successfully", updated)


@router.patch("/{cv_id}/preferences", response_model=BuildCVEnvelopeResponse)
async def patch_preferences(cv_id: str, req: PreferencesUpdateRequest, user: Dict[str, Any] = Depends(verify_token)):
    payload = req.model_dump(exclude_none=True)
    patch: Dict[str, Any] = {"preferences": payload}
    export_payload = {
        key: value
        for key, value in payload.items()
        if key in {"template_id", "theme", "page_limit_mode"}
    }
    if export_payload:
        patch["export_options"] = export_payload
    updated = repo.patch_fields(_uid(user), cv_id, patch)
    return _ok("Preferences updated successfully", updated)


@router.patch("/{cv_id}/skills", response_model=BuildCVEnvelopeResponse)
async def patch_skills(cv_id: str, req: SkillsUpdateRequest, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.patch_fields(_uid(user), cv_id, {"skills": req.model_dump(exclude_none=True)})
    return _ok("Skills updated successfully", updated)


@router.post("/{cv_id}/work-experience", response_model=BuildCVEnvelopeResponse)
async def add_work_experience(cv_id: str, req: WorkExperienceCreateRequest, user: Dict[str, Any] = Depends(verify_token)):
    item = req.model_dump(exclude_none=True)
    item["id"] = generate_section_id("exp")
    updated = repo.add_list_item(_uid(user), cv_id, "work_experience", item)
    return _ok("Work experience added successfully", updated)


@router.patch("/{cv_id}/work-experience/{experience_id}", response_model=BuildCVEnvelopeResponse)
async def update_work_experience(
    cv_id: str,
    experience_id: str,
    req: WorkExperienceUpdateRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    updated = repo.update_list_item(_uid(user), cv_id, "work_experience", experience_id, req.model_dump(exclude_none=True))
    return _ok("Work experience updated successfully", updated)


@router.delete("/{cv_id}/work-experience/{experience_id}", response_model=BuildCVEnvelopeResponse)
async def delete_work_experience(cv_id: str, experience_id: str, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.delete_list_item(_uid(user), cv_id, "work_experience", experience_id)
    return _ok("Work experience deleted successfully", updated)


@router.post("/{cv_id}/education", response_model=BuildCVEnvelopeResponse)
async def add_education(cv_id: str, req: EducationCreateRequest, user: Dict[str, Any] = Depends(verify_token)):
    item = req.model_dump(exclude_none=True)
    item["id"] = generate_section_id("edu")
    updated = repo.add_list_item(_uid(user), cv_id, "education", item)
    return _ok("Education added successfully", updated)


@router.patch("/{cv_id}/education/{education_id}", response_model=BuildCVEnvelopeResponse)
async def update_education(
    cv_id: str,
    education_id: str,
    req: EducationUpdateRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    updated = repo.update_list_item(_uid(user), cv_id, "education", education_id, req.model_dump(exclude_none=True))
    return _ok("Education updated successfully", updated)


@router.delete("/{cv_id}/education/{education_id}", response_model=BuildCVEnvelopeResponse)
async def delete_education(cv_id: str, education_id: str, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.delete_list_item(_uid(user), cv_id, "education", education_id)
    return _ok("Education deleted successfully", updated)


@router.post("/{cv_id}/projects", response_model=BuildCVEnvelopeResponse)
async def add_project(cv_id: str, req: ProjectCreateRequest, user: Dict[str, Any] = Depends(verify_token)):
    item = req.model_dump(exclude_none=True)
    item["id"] = generate_section_id("prj")
    updated = repo.add_list_item(_uid(user), cv_id, "projects", item)
    return _ok("Project added successfully", updated)


@router.patch("/{cv_id}/projects/{project_id}", response_model=BuildCVEnvelopeResponse)
async def update_project(
    cv_id: str,
    project_id: str,
    req: ProjectUpdateRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    updated = repo.update_list_item(_uid(user), cv_id, "projects", project_id, req.model_dump(exclude_none=True))
    return _ok("Project updated successfully", updated)


@router.delete("/{cv_id}/projects/{project_id}", response_model=BuildCVEnvelopeResponse)
async def delete_project(cv_id: str, project_id: str, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.delete_list_item(_uid(user), cv_id, "projects", project_id)
    return _ok("Project deleted successfully", updated)


@router.post("/{cv_id}/certifications", response_model=BuildCVEnvelopeResponse)
async def add_certification(cv_id: str, req: CertificationCreateRequest, user: Dict[str, Any] = Depends(verify_token)):
    item = req.model_dump(exclude_none=True)
    item["id"] = generate_section_id("cert")
    updated = repo.add_list_item(_uid(user), cv_id, "certifications", item)
    return _ok("Certification added successfully", updated)


@router.patch("/{cv_id}/certifications/{certification_id}", response_model=BuildCVEnvelopeResponse)
async def update_certification(
    cv_id: str,
    certification_id: str,
    req: CertificationUpdateRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    updated = repo.update_list_item(_uid(user), cv_id, "certifications", certification_id, req.model_dump(exclude_none=True))
    return _ok("Certification updated successfully", updated)


@router.delete("/{cv_id}/certifications/{certification_id}", response_model=BuildCVEnvelopeResponse)
async def delete_certification(cv_id: str, certification_id: str, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.delete_list_item(_uid(user), cv_id, "certifications", certification_id)
    return _ok("Certification deleted successfully", updated)


@router.post("/{cv_id}/additional-sections", response_model=BuildCVEnvelopeResponse)
async def add_additional_section(cv_id: str, req: AdditionalSectionCreateRequest, user: Dict[str, Any] = Depends(verify_token)):
    item = req.model_dump(exclude_none=True)
    item["id"] = generate_section_id("add")
    updated = repo.add_list_item(_uid(user), cv_id, "additional_sections", item)
    return _ok("Additional section added successfully", updated)


@router.patch("/{cv_id}/additional-sections/{section_id}", response_model=BuildCVEnvelopeResponse)
async def update_additional_section(
    cv_id: str,
    section_id: str,
    req: AdditionalSectionUpdateRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    updated = repo.update_list_item(_uid(user), cv_id, "additional_sections", section_id, req.model_dump(exclude_none=True))
    return _ok("Additional section updated successfully", updated)


@router.delete("/{cv_id}/additional-sections/{section_id}", response_model=BuildCVEnvelopeResponse)
async def delete_additional_section(cv_id: str, section_id: str, user: Dict[str, Any] = Depends(verify_token)):
    updated = repo.delete_list_item(_uid(user), cv_id, "additional_sections", section_id)
    return _ok("Additional section deleted successfully", updated)


@router.post("/{cv_id}/ai/generate-summary", response_model=BuildCVEnvelopeResponse)
async def ai_generate_summary(
    cv_id: str,
    req: AIGenerateSummaryRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    ai_result = await ai_service.generate_summary(cv_doc, req.job_description, req.tone.value)
    updated = repo.patch_fields(
        uid,
        cv_id,
        {
            "target": {"summary": ai_result.get("summary")},
            "ai_metadata": {"generate_summary": ai_result},
        },
    )
    return _ok("AI summary generated successfully", {"ai_result": ai_result, "cv": updated})


@router.post("/{cv_id}/ai/rewrite-experience", response_model=BuildCVEnvelopeResponse)
async def ai_rewrite_experience(
    cv_id: str,
    req: AIRewriteExperienceRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    ai_result = await ai_service.rewrite_experience(cv_doc, req.experience_id, req.target_role)
    experience_id = ai_result.get("experience_id")
    if not experience_id:
        raise HTTPException(status_code=422, detail="No experience found to rewrite")

    repo.update_list_item(
        uid,
        cv_id,
        "work_experience",
        experience_id,
        {"bullets": ai_result.get("bullets") or []},
    )
    updated = repo.patch_fields(uid, cv_id, {"ai_metadata": {"rewrite_experience": ai_result}})
    return _ok("AI experience rewrite completed", {"ai_result": ai_result, "cv": updated})


@router.post("/{cv_id}/ai/suggest-skills", response_model=BuildCVEnvelopeResponse)
async def ai_suggest_skills(
    cv_id: str,
    req: AISuggestSkillsRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    ai_result = await ai_service.suggest_skills(cv_doc, req.job_description, req.max_skills)
    updated = repo.patch_fields(
        uid,
        cv_id,
        {
            "skills": {"skills": ai_result.get("skills") or []},
            "ai_metadata": {"suggest_skills": ai_result},
        },
    )
    return _ok("AI skills suggested successfully", {"ai_result": ai_result, "cv": updated})


@router.post("/{cv_id}/ai/detect-gaps", response_model=BuildCVEnvelopeResponse)
async def ai_detect_gaps(
    cv_id: str,
    req: AIDetectGapsRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    ai_result = await ai_service.detect_gaps(cv_doc, req.job_description)
    updated = repo.patch_fields(uid, cv_id, {"ai_metadata": {"detect_gaps": ai_result}})
    return _ok("AI gap detection completed", {"ai_result": ai_result, "cv": updated})


@router.post("/{cv_id}/ai/review", response_model=BuildCVEnvelopeResponse)
async def ai_review(cv_id: str, req: AIReviewRequest, user: Dict[str, Any] = Depends(verify_token)):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    ai_result = await ai_service.review(cv_doc, req.job_description)
    updated = repo.patch_fields(uid, cv_id, {"ai_metadata": {"review": ai_result}})
    return _ok("AI review completed", {"ai_result": ai_result, "cv": updated})


@router.post("/{cv_id}/ai/target-role", response_model=BuildCVEnvelopeResponse)
async def ai_target_role(
    cv_id: str,
    req: AITargetRoleRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    ai_result = await ai_service.target_role(cv_doc, req.desired_role, req.job_description)
    updated = repo.patch_fields(
        uid,
        cv_id,
        {
            "target": {"target_role": ai_result.get("recommended_target_role")},
            "ai_metadata": {"target_role": ai_result},
        },
    )
    return _ok("AI target role suggestion completed", {"ai_result": ai_result, "cv": updated})


@router.post("/{cv_id}/ai/generate-suggestion", response_model=BuildCVEnvelopeResponse)
async def ai_generate_suggestion(
    cv_id: str,
    req: AIGenerateSuggestionRequest,
    user: Dict[str, Any] = Depends(verify_token),
):
    uid = _uid(user)
    cv_doc = repo.get_raw_for_user(uid, cv_id)
    if isinstance(req.draft_cv, dict):
        cv_doc = _deep_merge_dicts(cv_doc, req.draft_cv)
    ai_result = await ai_service.generate_dynamic_suggestion(
        cv_doc=cv_doc,
        suggestion_type=req.suggestion_type.value,
        prompt=req.prompt,
        context=req.context,
        job_description=req.job_description,
        tone=req.tone.value if req.tone else None,
        max_items=req.max_items,
        section_id=req.section_id,
    )
    updated = _apply_suggestion_to_cv(uid, cv_id, req, ai_result)
    metadata_key = f"dynamic_{req.suggestion_type.value}"
    final_cv = repo.patch_fields(uid, cv_id, {"ai_metadata": {metadata_key: ai_result}})
    if updated is not None:
        final_cv = repo.get_for_user(uid, cv_id)
    return _ok("AI suggestion generated successfully", {"ai_result": ai_result, "cv": final_cv})


@router.get("/{cv_id}/preview-html", response_class=HTMLResponse)
async def preview_html(
    cv_id: str,
    user: Dict[str, Any] = Depends(verify_token),
    template_id: Optional[TemplateId] = Query(default=None),
):
    cv_doc = repo.get_raw_for_user(_uid(user), cv_id)
    data = build_preview_data(cv_doc)
    html = render_preview_html(data, template_id.value if template_id else None)
    return HTMLResponse(content=html)


@router.get("/{cv_id}/export/pdf")
async def export_pdf(
    cv_id: str,
    request: Request,
    user: Dict[str, Any] = Depends(verify_token),
    template_id: Optional[TemplateId] = Query(default=None),
):
    HTML = _load_weasyprint_html()
    if HTML is None:
        raise HTTPException(status_code=503, detail="PDF export is unavailable. Install WeasyPrint on the backend.")

    cv_doc = repo.get_raw_for_user(_uid(user), cv_id)
    data = build_preview_data(cv_doc)
    html = render_preview_html(data, template_id.value if template_id else None)
    pricing = feature_pricing_service.get_settings()

    try:
        pdf_bytes = HTML(string=html).write_pdf()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to generate PDF: {exc}")
    if pricing.build_cv_download_cost > 0 and not premium_access_service.is_premium(_uid(user)) and not is_website_request(request):
        try:
            wallet_service.spend_feature_points(
                _uid(user),
                pricing.build_cv_download_cost,
                "build_cv_pdf_export",
                {"cv_id": cv_id, "template_id": template_id.value if template_id else "default"},
            )
        except HTTPException as exc:
            if exc.status_code == 409:
                raise HTTPException(status_code=409, detail=f"You need {pricing.build_cv_download_cost} points.")
            raise

    filename = f"{(data.get('personal_info') or {}).get('full_name') or 'cv-preview'}.pdf"
    safe_filename = filename.replace("/", "-").replace("\\", "-")
    headers = {
        "Content-Disposition": f'attachment; filename="{safe_filename}"',
    }
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)
