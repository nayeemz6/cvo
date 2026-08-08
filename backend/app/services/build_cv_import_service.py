from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

from app.schemas.cv_analysis_schema import NormalizedCV
from app.utils.build_cv_helpers import generate_section_id


def _clean(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _dedupe(values: Iterable[str]) -> List[str]:
    seen: set[str] = set()
    ordered: List[str] = []
    for value in values:
        item = _clean(value)
        if not item:
            continue
        key = item.casefold()
        if key in seen:
            continue
        seen.add(key)
        ordered.append(item)
    return ordered


def _resolve_links(personal_info: Any) -> Dict[str, Optional[str]]:
    linkedin = _clean(getattr(personal_info, "linkedin", None))
    portfolio = _clean(getattr(personal_info, "portfolio", None))
    website = _clean(getattr(personal_info, "website", None))

    github = None
    extras = [portfolio, website]
    for value in extras:
        if not value:
            continue
        lower = value.casefold()
        if "github.com" in lower and not github:
            github = value
        elif not portfolio:
            portfolio = value

    if github and portfolio and portfolio == github:
        portfolio = website if website and website != github else None

    return {
        "linkedin": linkedin,
        "github": github,
        "portfolio": portfolio or website,
    }


def _map_employment_type(value: Optional[str]) -> str:
    text = (value or "").strip().casefold().replace("-", " ").replace("_", " ")
    mapping = {
        "full time": "full_time",
        "permanent": "full_time",
        "part time": "part_time",
        "contract": "contract",
        "internship": "internship",
        "intern": "internship",
        "freelance": "freelance",
        "temporary": "temporary",
        "temp": "temporary",
    }
    return mapping.get(text, "full_time")


def _join_lines(values: Iterable[str]) -> Optional[str]:
    cleaned = _dedupe(values)
    return "\n".join(cleaned) if cleaned else None


def _build_additional_sections(normalized_cv: NormalizedCV) -> List[Dict[str, Any]]:
    sections: List[Dict[str, Any]] = []
    additional = normalized_cv.additional_sections

    named_sections = [
        ("Languages", normalized_cv.skills.languages),
        ("Awards", additional.awards),
        ("Publications", additional.publications),
        ("Volunteering", additional.volunteering),
        ("Interests", additional.interests),
    ]
    for title, items in named_sections:
        content = _join_lines(items)
        if content:
            sections.append(
                {
                    "id": generate_section_id("add"),
                    "title": title,
                    "content": content,
                }
            )

    for title, items in (additional.custom_sections or {}).items():
        content = _join_lines(items)
        if content:
            sections.append(
                {
                    "id": generate_section_id("add"),
                    "title": _clean(title) or "Additional Information",
                    "content": content,
                }
            )

    return sections


def _flatten_skills(normalized_cv: NormalizedCV) -> List[str]:
    skills = normalized_cv.skills
    return _dedupe(
        [
            *skills.technical_skills,
            *skills.tools,
            *skills.frameworks,
            *skills.databases,
            *skills.cloud,
            *skills.soft_skills,
            *skills.certifications,
        ]
    )


def build_build_cv_import_payload(
    normalized_cv: NormalizedCV,
    existing_doc: Optional[Dict[str, Any]] = None,
    source_filename: Optional[str] = None,
    source_file_type: Optional[str] = None,
) -> Dict[str, Any]:
    existing = existing_doc or {}
    existing_target = existing.get("target") or {}
    existing_preferences = existing.get("preferences") or {}
    existing_export_options = existing.get("export_options") or {}
    existing_ai_metadata = dict(existing.get("ai_metadata") or {})
    links = _resolve_links(normalized_cv.personal_info)

    work_experience = [
        {
            "id": item.id or generate_section_id("exp"),
            "company": _clean(item.company),
            "role": _clean(item.job_title),
            "location": _clean(item.location),
            "start_date": _clean(item.start_date),
            "end_date": _clean(item.end_date),
            "is_current": bool(item.is_current),
            "employment_type": _map_employment_type(item.employment_type),
            "bullets": _dedupe(item.bullets or item.achievements or []),
            "technologies": _dedupe(item.technologies),
        }
        for item in normalized_cv.work_experience
    ]

    education = [
        {
            "id": item.id or generate_section_id("edu"),
            "institution": _clean(item.institution),
            "degree": _clean(item.degree),
            "field": _clean(item.field_of_study),
            "start_date": _clean(item.start_date),
            "end_date": _clean(item.end_date),
            "grade": _clean(item.grade),
            "details": _clean(item.location),
        }
        for item in normalized_cv.education
    ]

    projects = [
        {
            "id": item.id or generate_section_id("prj"),
            "name": _clean(item.name),
            "role": _clean(item.role),
            "description": _clean(item.description) or _join_lines(item.bullets),
            "link": _clean(item.link),
            "technologies": _dedupe(item.technologies),
        }
        for item in normalized_cv.projects
    ]

    certifications = [
        {
            "id": item.id or generate_section_id("cert"),
            "name": _clean(item.name),
            "issuer": _clean(item.issuer),
            "issue_date": _clean(item.issue_date),
            "expiry_date": _clean(item.expiry_date),
            "credential_id": _clean(item.credential_id),
            "credential_url": None,
            "notes": None,
        }
        for item in normalized_cv.certifications
    ]

    existing_ai_metadata["import_cv"] = {
        "file_name": _clean(source_filename),
        "file_type": _clean(source_file_type),
        "parser_source": normalized_cv.parser_source,
        "parser_confidence_score": normalized_cv.parser_confidence_score,
        "parser_warnings": normalized_cv.parser_warnings,
        "low_confidence_sections": normalized_cv.low_confidence_sections,
        "review_recommendations": normalized_cv.review_recommendations,
    }

    file_stem = Path(source_filename or "").stem.strip() if source_filename else ""

    return {
        "version_name": existing.get("version_name") or (file_stem if file_stem else "Imported Build CV"),
        "status": "draft",
        "target": {
            "target_role": existing_target.get("target_role"),
            "target_industry": existing_target.get("target_industry"),
            "summary": _clean(normalized_cv.professional_summary) or existing_target.get("summary"),
            "tone": existing_target.get("tone") or "formal",
        },
        "personal_info": {
            "full_name": _clean(normalized_cv.personal_info.full_name),
            "email": _clean(normalized_cv.personal_info.email),
            "phone": _clean(normalized_cv.personal_info.phone),
            "location": _clean(normalized_cv.personal_info.location),
            "linkedin": links["linkedin"],
            "github": links["github"],
            "portfolio": links["portfolio"],
        },
        "preferences": existing_preferences,
        "work_experience": work_experience,
        "education": education,
        "skills": {
            "skills": _flatten_skills(normalized_cv),
        },
        "projects": projects,
        "certifications": certifications,
        "additional_sections": _build_additional_sections(normalized_cv),
        "ai_metadata": existing_ai_metadata,
        "export_options": existing_export_options,
    }
