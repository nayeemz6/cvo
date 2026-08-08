from __future__ import annotations
from pathlib import Path
import re
from datetime import datetime
from typing import Any, Dict, List
from jinja2 import Environment, FileSystemLoader, select_autoescape
from app.schemas.cv_analysis_schema import NormalizedCV
from app.utils.build_cv_helpers import normalize_build_cv_document, normalize_section_array


_TEMPLATE_MAP = {
    "default": "cv_preview_default.html",
    "modern": "cv_preview_modern.html",
    "classic": "cv_preview_classic.html",
    "technical_sidebar": "cv_preview_technical_sidebar.html",
    "executive_clean": "cv_preview_executive_clean.html",
    "minimal_serif": "cv_preview_minimal_serif.html",
    "graduate_starter": "cv_preview_graduate_starter.html",
    "consulting_brief": "cv_preview_consulting_brief.html",
    "creative_minimal": "cv_preview_creative_minimal.html",
    "academic_research": "cv_preview_academic_research.html",
    "operations_dense": "cv_preview_operations_dense.html",
}

_template_dir = Path(__file__).resolve().parents[1] / "templates"
_env = Environment(
    loader=FileSystemLoader(str(_template_dir)),
    autoescape=select_autoescape(["html", "xml"]),
)


def _pick_value(*values: Any) -> Any:
    for value in values:
        if isinstance(value, str) and value.strip():
            return value
        if isinstance(value, list) and value:
            return value
        if value not in (None, "", []):
            return value
    return ""


def _flatten_points(*values: Any) -> List[str]:
    for value in values:
        if isinstance(value, list) and value:
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str) and value.strip():
            return [line.strip() for line in value.split("\n") if line.strip()]
    return []


def _has_text(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _clean_list(values: List[Any]) -> List[Any]:
    return [value for value in values if value not in (None, "", [], {})]


def _format_month_year(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    raw = value.strip()
    if not raw:
        return ""
    if raw.casefold() in {"present", "current"}:
        return "Present"

    direct_patterns = [
        "%b %Y",
        "%B %Y",
        "%Y-%m-%d",
        "%Y-%m",
        "%m/%Y",
        "%m-%Y",
        "%d/%m/%Y",
        "%d-%m-%Y",
    ]
    for pattern in direct_patterns:
        try:
            parsed = datetime.strptime(raw, pattern)
            return parsed.strftime("%b %Y")
        except ValueError:
            continue

    compact = re.sub(r"\s+", " ", raw)
    match = re.search(r"([A-Za-z]{3,9})\s+(\d{4})", compact)
    if match:
        try:
            parsed = datetime.strptime(f"{match.group(1)} {match.group(2)}", "%b %Y")
        except ValueError:
            try:
                parsed = datetime.strptime(f"{match.group(1)} {match.group(2)}", "%B %Y")
            except ValueError:
                parsed = None
        if parsed:
            return parsed.strftime("%b %Y")

    year_only = re.fullmatch(r"\d{4}", compact)
    if year_only:
        return compact
    return raw


def _project_bullets_from_value(value: Any) -> List[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str) and value.strip():
        if "\n" in value:
            return [line.strip("-• \t") for line in value.splitlines() if line.strip()]
        return [value.strip()]
    return []


def build_preview_data(cv_doc: Dict[str, Any]) -> Dict[str, Any]:
    cv_doc = normalize_build_cv_document(cv_doc)
    personal = cv_doc.get("personal_info", {}) if isinstance(cv_doc.get("personal_info"), dict) else {}
    target = cv_doc.get("target", {}) if isinstance(cv_doc.get("target"), dict) else {}
    skills = cv_doc.get("skills", {}) if isinstance(cv_doc.get("skills"), dict) else {}

    work_experience = []
    for item in normalize_section_array(cv_doc.get("work_experience")):
        entry = {
            "company": item.get("company"),
            "role": item.get("role"),
            "location": item.get("location"),
            "start_date": _format_month_year(item.get("start_date")),
            "end_date": _format_month_year(item.get("end_date")),
            "bullets": _flatten_points(
                item.get("bullets"),
                item.get("final_bullets"),
                item.get("ai_generated_bullets"),
                item.get("achievements_raw"),
                item.get("responsibilities_raw"),
            ),
        }
        if _has_text(entry.get("company")) or _has_text(entry.get("role")) or entry.get("bullets"):
            work_experience.append(entry)

    education = []
    for item in normalize_section_array(cv_doc.get("education")):
        entry = {
            "institution": item.get("institution"),
            "degree": item.get("degree"),
            "field": item.get("field"),
            "start_date": _format_month_year(item.get("start_date")),
            "end_date": _format_month_year(item.get("end_date")),
            "details": _pick_value(item.get("details"), item.get("details_final"), item.get("details_ai"), item.get("details_raw")),
        }
        if _has_text(entry.get("institution")) or _has_text(entry.get("degree")) or _has_text(entry.get("field")):
            education.append(entry)

    projects = []
    for item in normalize_section_array(cv_doc.get("projects")):
        entry = {
            "name": item.get("name"),
            "role": item.get("role"),
            "description": _pick_value(item.get("description"), item.get("description_final"), item.get("description_ai"), item.get("description_raw")),
            "bullets": _project_bullets_from_value(_pick_value(item.get("description"), item.get("description_final"), item.get("description_ai"), item.get("description_raw"))),
            "link": item.get("link"),
            "technologies": _clean_list(item.get("technologies") or []),
        }
        if _has_text(entry.get("name")) or _has_text(entry.get("description")) or entry.get("technologies"):
            projects.append(entry)

    certifications = []
    for item in normalize_section_array(cv_doc.get("certifications")):
        entry = {
            "name": item.get("name"),
            "issuer": item.get("issuer"),
            "issue_date": _format_month_year(item.get("issue_date")),
            "expiry_date": _format_month_year(item.get("expiry_date")),
            "credential_id": item.get("credential_id"),
        }
        if _has_text(entry.get("name")) or _has_text(entry.get("issuer")):
            certifications.append(entry)

    additional_sections = []
    for item in normalize_section_array(cv_doc.get("additional_sections")):
        title = _pick_value(item.get("title"))
        content = _pick_value(item.get("content"), item.get("content_final"), item.get("content_ai"), item.get("content_raw"))
        if _has_text(title) and _has_text(content):
            additional_sections.append({
                "title": title,
                "content": content,
            })

    skill_values = _pick_value(skills.get("skills"), skills.get("skills_final"), skills.get("skills_ai_suggested"), skills.get("skills_raw"))
    skill_list = _clean_list(skill_values if isinstance(skill_values, list) else _flatten_points(skill_values))

    return {
        "id": cv_doc.get("id"),
        "version_name": cv_doc.get("version_name"),
        "personal_info": personal,
        "summary": _pick_value(target.get("summary"), target.get("summary_final"), target.get("summary_ai"), target.get("summary_raw")),
        "target_role": target.get("target_role"),
        "skills": skill_list,
        "work_experience": work_experience,
        "education": education,
        "projects": projects,
        "certifications": certifications,
        "additional_sections": additional_sections,
        "template_id": (
            (cv_doc.get("export_options") or {}).get("template_id")
            if isinstance(cv_doc.get("export_options"), dict)
            else "default"
        ) or "default",
    }


def build_preview_data_from_normalized_cv(normalized_cv: NormalizedCV | Dict[str, Any], template_id: str = "default") -> Dict[str, Any]:
    cv = normalized_cv.model_dump() if hasattr(normalized_cv, "model_dump") else dict(normalized_cv or {})
    personal = cv.get("personal_info") or {}
    skills = cv.get("skills") or {}
    additional = cv.get("additional_sections") or {}

    work_experience = []
    for item in cv.get("work_experience") or []:
        entry = {
            "company": item.get("company"),
            "role": item.get("job_title"),
            "location": item.get("location"),
            "start_date": _format_month_year(item.get("start_date")),
            "end_date": _format_month_year(item.get("end_date")) or ("Present" if item.get("is_current") else ""),
            "bullets": _clean_list(item.get("bullets") or []),
        }
        if _has_text(entry.get("company")) or _has_text(entry.get("role")) or entry.get("bullets"):
            work_experience.append(entry)

    education = []
    for item in cv.get("education") or []:
        entry = {
            "institution": item.get("institution"),
            "degree": item.get("degree"),
            "field": item.get("field_of_study"),
            "start_date": _format_month_year(item.get("start_date")),
            "end_date": _format_month_year(item.get("end_date")),
            "details": "",
        }
        if _has_text(entry.get("institution")) or _has_text(entry.get("degree")) or _has_text(entry.get("field")):
            education.append(entry)

    projects = []
    for item in cv.get("projects") or []:
        description = _pick_value(item.get("description"))
        if not description and item.get("bullets"):
            description = "\n".join(_clean_list(item.get("bullets") or []))
        entry = {
            "name": item.get("name"),
            "role": item.get("role"),
            "description": description,
            "bullets": _project_bullets_from_value(description or item.get("bullets") or []),
            "link": item.get("link"),
            "technologies": _clean_list(item.get("technologies") or []),
        }
        if _has_text(entry.get("name")) or _has_text(entry.get("description")) or entry.get("technologies"):
            projects.append(entry)

    certifications = []
    for item in cv.get("certifications") or []:
        entry = {
            "name": item.get("name"),
            "issuer": item.get("issuer"),
            "issue_date": _format_month_year(item.get("issue_date")),
            "expiry_date": _format_month_year(item.get("expiry_date")),
            "credential_id": item.get("credential_id"),
        }
        if _has_text(entry.get("name")) or _has_text(entry.get("issuer")):
            certifications.append(entry)

    additional_sections = []
    if additional.get("awards"):
        additional_sections.append({"title": "Awards", "content": "\n".join(_clean_list(additional.get("awards") or []))})
    if additional.get("publications"):
        additional_sections.append({"title": "Publications", "content": "\n".join(_clean_list(additional.get("publications") or []))})
    if additional.get("volunteering"):
        additional_sections.append({"title": "Volunteering", "content": "\n".join(_clean_list(additional.get("volunteering") or []))})
    if additional.get("interests"):
        additional_sections.append({"title": "Interests", "content": "\n".join(_clean_list(additional.get("interests") or []))})
    for title, lines in (additional.get("custom_sections") or {}).items():
        if _has_text(title) and lines:
            additional_sections.append({"title": str(title), "content": "\n".join(_clean_list(lines))})

    skill_list = _clean_list(
        (skills.get("technical_skills") or [])
        + (skills.get("tools") or [])
        + (skills.get("frameworks") or [])
        + (skills.get("databases") or [])
        + (skills.get("cloud") or [])
        + (skills.get("soft_skills") or [])
        + (skills.get("languages") or [])
        + (skills.get("certifications") or [])
    )

    return {
        "id": cv.get("id") or "optimized-final",
        "version_name": "Optimized CV",
        "personal_info": personal,
        "summary": cv.get("professional_summary") or "",
        "target_role": cv.get("target_role") or "",
        "skills": skill_list,
        "work_experience": work_experience,
        "education": education,
        "projects": projects,
        "certifications": certifications,
        "additional_sections": additional_sections,
        "template_id": template_id or "default",
    }


def render_preview_html(preview_data: Dict[str, Any], template_id: str | None = None) -> str:
    chosen = template_id or str(preview_data.get("template_id") or "default")
    template_name = _TEMPLATE_MAP.get(chosen, "cv_preview_default.html")
    template = _env.get_template(template_name)
    return template.render(cv=preview_data)


def render_preview_html_compact(preview_data: Dict[str, Any], template_id: str | None = None) -> str:
    html = render_preview_html(preview_data, template_id)
    compact_css = """
    <style id="compact-preview-overrides">
      html, body {
        min-height: auto !important;
        height: auto !important;
        overflow: hidden !important;
      }
      body {
        background: #ffffff !important;
      }
      .page {
        max-width: none !important;
        width: 100% !important;
        margin: 0 !important;
        min-height: auto !important;
        height: auto !important;
        padding: 14px 16px 18px !important;
        gap: 10px !important;
      }
      header {
        margin-bottom: 0 !important;
        padding-bottom: 10px !important;
      }
      h1 {
        font-size: 20px !important;
        margin-bottom: 4px !important;
      }
      h2 {
        font-size: 10px !important;
        padding-bottom: 4px !important;
        margin-bottom: 6px !important;
      }
      section {
        margin-top: 10px !important;
        margin-bottom: 0 !important;
      }
      .summary,
      .skills,
      .contact,
      .links,
      .entry-subtitle,
      .entry-meta,
      .project-tech,
      .credential-meta,
      .additional-content,
      p,
      li {
        font-size: 10px !important;
        line-height: 1.35 !important;
      }
      .entry-title {
        font-size: 11px !important;
      }
      .entry {
        margin-bottom: 8px !important;
      }
      ul {
        margin-top: 5px !important;
        margin-bottom: 0 !important;
      }
      .entry-head {
        gap: 6px !important;
      }
    </style>
    """
    return html.replace("</head>", f"{compact_css}</head>")


def build_sample_preview_data(template_id: str = "default") -> Dict[str, Any]:
    return {
        "id": "sample",
        "version_name": "Sample CV",
        "personal_info": {
            "full_name": "Alex Morgan",
            "email": "alex.morgan@example.com",
            "phone": "+44 7700 900123",
            "location": "London, UK",
            "linkedin": "linkedin.com/in/alexmorgan",
            "github": "github.com/alexmorgan",
            "portfolio": "alexmorgan.dev",
        },
        "summary": (
            "Results-focused professional with experience delivering structured projects, improving workflows, "
            "and presenting clear outcomes to stakeholders. Strong across cross-functional collaboration, analysis, "
            "and execution, with a practical approach to turning requirements into measurable impact."
        ),
        "target_role": "Product Analyst",
        "skills": [
            "Stakeholder Communication",
            "Data Analysis",
            "Process Improvement",
            "Reporting",
            "Project Coordination",
            "Documentation",
        ],
        "work_experience": [
            {
                "company": "Northbridge Group",
                "role": "Operations Analyst",
                "location": "London, UK",
                "start_date": "Mar 2024",
                "end_date": "Present",
                "bullets": [
                    "Built weekly reporting workflows that improved decision-making visibility across internal teams.",
                    "Coordinated data collection and analysis for business reviews and operational planning.",
                    "Worked with stakeholders to streamline internal processes and reduce manual effort.",
                ],
            },
            {
                "company": "BrightPath Services",
                "role": "Project Coordinator",
                "location": "Manchester, UK",
                "start_date": "Jan 2022",
                "end_date": "Feb 2024",
                "bullets": [
                    "Supported delivery planning, documentation, and cross-team communication across multiple initiatives.",
                    "Tracked actions, timelines, and risks to keep workstreams aligned with delivery goals.",
                ],
            },
        ],
        "education": [
            {
                "institution": "University of Leeds",
                "degree": "MSc",
                "field": "Business Analytics",
                "start_date": "Sep 2020",
                "end_date": "Sep 2021",
                "details": "Data Visualisation\nBusiness Intelligence\nStatistical Modelling",
            }
        ],
        "projects": [
            {
                "name": "Performance Dashboard",
                "role": "Lead Contributor",
                "description": "Designed a KPI reporting view that helped leadership monitor trends and action gaps more clearly.",
                "link": "portfolio.example.com/performance-dashboard",
                "technologies": ["Power BI", "Excel", "SQL"],
            }
        ],
        "certifications": [
            {
                "name": "PRINCE2 Foundation",
                "issuer": "PeopleCert",
                "issue_date": "Jun 2023",
                "expiry_date": "",
                "credential_id": "PC-123456",
            }
        ],
        "additional_sections": [
            {
                "title": "Achievements",
                "content": "Recognised for improving reporting quality and coordinating multi-stakeholder delivery.",
            }
        ],
        "template_id": template_id or "default",
    }
