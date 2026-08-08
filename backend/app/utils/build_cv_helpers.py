from __future__ import annotations
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Dict, List
from uuid import uuid4


def generate_section_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:12]}"


def normalize_section_array(value: Any) -> List[Dict[str, Any]]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    return []


def deep_merge_dict(base: Dict[str, Any], patch: Dict[str, Any]) -> Dict[str, Any]:
    merged = deepcopy(base)
    for key, value in patch.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = deep_merge_dict(merged[key], value)
        else:
            merged[key] = value
    return merged


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def default_build_cv_document() -> Dict[str, Any]:
    return {
        "version_name": "Untitled Build CV",
        "status": "draft",
        "source_type": "build_cv",
        "target": {
            "target_role": None,
            "target_industry": None,
            "summary": None,
            "tone": "formal",
        },
        "personal_info": {
            "full_name": None,
            "email": None,
            "phone": None,
            "location": None,
            "linkedin": None,
            "github": None,
            "portfolio": None,
        },
        "preferences": {
            "template_id": "default",
            "theme": "professional",
            "page_limit_mode": "flexible_two_page",
            "include_photo": False,
            "cv_mode": "general",
        },
        "work_experience": [],
        "education": [],
        "skills": {
            "skills": [],
        },
        "projects": [],
        "certifications": [],
        "additional_sections": [],
        "ai_metadata": {},
        "export_options": {
            "template_id": "default",
            "theme": "professional",
            "page_limit_mode": "flexible_two_page",
        },
    }


def normalize_build_cv_document(document: Dict[str, Any]) -> Dict[str, Any]:
    base = default_build_cv_document()
    merged = deep_merge_dict(base, document)
    merged["work_experience"] = normalize_section_array(merged.get("work_experience"))
    merged["education"] = normalize_section_array(merged.get("education"))
    merged["projects"] = normalize_section_array(merged.get("projects"))
    merged["certifications"] = normalize_section_array(merged.get("certifications"))
    merged["additional_sections"] = normalize_section_array(merged.get("additional_sections"))

    if not isinstance(merged.get("skills"), dict):
        merged["skills"] = base["skills"]
    if not isinstance(merged.get("preferences"), dict):
        merged["preferences"] = base["preferences"]
    if not isinstance(merged.get("target"), dict):
        merged["target"] = base["target"]
    if not isinstance(merged.get("personal_info"), dict):
        merged["personal_info"] = base["personal_info"]
    personal_info = merged.get("personal_info", {})
    if not personal_info.get("github"):
        personal_info["github"] = personal_info.get("website") or None
    personal_info.pop("website", None)
    if not isinstance(merged.get("ai_metadata"), dict):
        merged["ai_metadata"] = {}
    if not isinstance(merged.get("export_options"), dict):
        merged["export_options"] = base["export_options"]

    target = merged.get("target", {})
    if not target.get("summary"):
        target["summary"] = (
            target.get("summary_final")
            or target.get("summary_ai")
            or target.get("summary_raw")
            or None
        )
    target.pop("summary_raw", None)
    target.pop("summary_ai", None)
    target.pop("summary_final", None)

    skills = merged.get("skills", {})
    if not skills.get("skills"):
        skills["skills"] = (
            skills.get("skills_final")
            or skills.get("skills_ai_suggested")
            or skills.get("skills_raw")
            or []
        )
    skills.pop("skills_raw", None)
    skills.pop("skills_ai_suggested", None)
    skills.pop("skills_final", None)

    for item in merged["work_experience"]:
        if not item.get("bullets"):
            item["bullets"] = (
                item.get("final_bullets")
                or item.get("ai_generated_bullets")
                or item.get("achievements_raw")
                or item.get("responsibilities_raw")
                or []
            )
        item.pop("responsibilities_raw", None)
        item.pop("achievements_raw", None)
        item.pop("ai_generated_bullets", None)
        item.pop("final_bullets", None)

    for item in merged["education"]:
        if not item.get("details"):
            item["details"] = (
                item.get("details_final")
                or item.get("details_ai")
                or item.get("details_raw")
                or None
            )
        item.pop("details_raw", None)
        item.pop("details_ai", None)
        item.pop("details_final", None)

    for item in merged["projects"]:
        if not item.get("description"):
            item["description"] = (
                item.get("description_final")
                or item.get("description_ai")
                or item.get("description_raw")
                or None
            )
        item.pop("description_raw", None)
        item.pop("description_ai", None)
        item.pop("description_final", None)

    for item in merged["certifications"]:
        if not item.get("notes"):
            item["notes"] = (
                item.get("notes_final")
                or item.get("notes_ai")
                or item.get("notes_raw")
                or None
            )
        item.pop("notes_raw", None)
        item.pop("notes_ai", None)
        item.pop("notes_final", None)

    for item in merged["additional_sections"]:
        if not item.get("content"):
            item["content"] = (
                item.get("content_final")
                or item.get("content_ai")
                or item.get("content_raw")
                or None
            )
        item.pop("content_raw", None)
        item.pop("content_ai", None)
        item.pop("content_final", None)

    return merged
