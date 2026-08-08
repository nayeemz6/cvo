from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone

from app.schemas.cv_analysis_schema import NormalizedCV
from app.schemas.cv_rewrite_schema import AcceptedRewrite, ApplyRewritesResponse


def apply_rewrites_to_cv(normalized_cv: NormalizedCV, accepted_rewrites: list[AcceptedRewrite]) -> ApplyRewritesResponse:
    final_cv = deepcopy(normalized_cv.model_dump())
    warnings: list[str] = []
    applied_ids: list[str] = []

    for rewrite in accepted_rewrites:
        applied = _apply_single(final_cv, rewrite)
        if applied:
            applied_ids.append(rewrite.rewrite_id)
        else:
            warnings.append(f"Could not apply rewrite {rewrite.rewrite_id} to {rewrite.section}")

    final_model = NormalizedCV.model_validate(final_cv)
    return ApplyRewritesResponse(
        final_structured_cv=final_model,
        final_render_text=_render_text(final_model),
        applied_rewrite_ids=applied_ids,
        warnings=warnings,
        metadata={
            "version": "phase2",
            "generated_at": datetime.now(timezone.utc),
            "warnings": warnings,
        },
    )


def _apply_single(final_cv: dict, rewrite: AcceptedRewrite) -> bool:
    section = rewrite.section
    if section == "professional_summary":
        final_cv["professional_summary"] = rewrite.rewritten
        return True
    if section == "skills":
        final_cv["skills"]["technical_skills"] = [item.strip() for item in rewrite.rewritten.split(",") if item.strip()]
        return True
    if section == "work_experience":
        return _apply_list_rewrite(final_cv.get("work_experience", []), rewrite, field="bullets")
    if section == "projects":
        return _apply_project_rewrite(final_cv.get("projects", []), rewrite)
    if section == "education":
        return _apply_list_text_rewrite(final_cv.get("education", []), rewrite)
    if section == "certifications":
        return _apply_list_text_rewrite(final_cv.get("certifications", []), rewrite)
    return False


def _apply_list_rewrite(items: list[dict], rewrite: AcceptedRewrite, field: str) -> bool:
    for item in items:
        if item.get("id") != rewrite.target_item_id:
            continue
        if rewrite.target_bullet_index is not None:
            bullets = list(item.get(field) or [])
            if 0 <= rewrite.target_bullet_index < len(bullets):
                bullets[rewrite.target_bullet_index] = rewrite.rewritten
                item[field] = bullets
                return True
            return False
        description = item.get("description")
        if description is not None:
            item["description"] = rewrite.rewritten
            return True
        bullets = list(item.get(field) or [])
        if bullets:
            bullets[0] = rewrite.rewritten
            item[field] = bullets
            return True
    return False


def _apply_project_rewrite(items: list[dict], rewrite: AcceptedRewrite) -> bool:
    for item in items:
        if item.get("id") != rewrite.target_item_id:
            continue
        if rewrite.target_bullet_index is not None:
            bullets = list(item.get("bullets") or [])
            if 0 <= rewrite.target_bullet_index < len(bullets):
                bullets[rewrite.target_bullet_index] = rewrite.rewritten
                item["bullets"] = bullets
                return True
            return False
        item["description"] = rewrite.rewritten
        return True
    return False


def _apply_list_text_rewrite(items: list[dict], rewrite: AcceptedRewrite) -> bool:
    for item in items:
        if item.get("id") != rewrite.target_item_id:
            continue
        if "field_of_study" in item:
            item["field_of_study"] = rewrite.rewritten
        elif "name" in item:
            item["name"] = rewrite.rewritten
        else:
            return False
        return True
    return False


def _render_text(normalized_cv: NormalizedCV) -> str:
    parts: list[str] = []
    if normalized_cv.personal_info.full_name:
        parts.append(normalized_cv.personal_info.full_name)
    if normalized_cv.professional_summary:
        parts.append("\nSUMMARY")
        parts.append(normalized_cv.professional_summary)
    if normalized_cv.skills.technical_skills:
        parts.append("\nSKILLS")
        parts.append(", ".join(normalized_cv.skills.technical_skills))
    if normalized_cv.work_experience:
        parts.append("\nEXPERIENCE")
        for item in normalized_cv.work_experience:
            parts.append(" | ".join(filter(None, [item.job_title, item.company, item.location])))
            parts.extend(f"- {bullet}" for bullet in item.bullets)
    if normalized_cv.projects:
        parts.append("\nPROJECTS")
        for item in normalized_cv.projects:
            parts.append(item.name or item.id)
            if item.description:
                parts.append(item.description)
            parts.extend(f"- {bullet}" for bullet in item.bullets)
    if normalized_cv.education:
        parts.append("\nEDUCATION")
        for item in normalized_cv.education:
            parts.append(" | ".join(filter(None, [item.degree, item.field_of_study, item.institution])))
    return "\n".join(parts).strip()
