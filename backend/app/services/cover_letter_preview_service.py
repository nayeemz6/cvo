from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from jinja2 import Environment, FileSystemLoader, select_autoescape

_template_dir = Path(__file__).resolve().parents[1] / "templates"
_env = Environment(
    loader=FileSystemLoader(str(_template_dir)),
    autoescape=select_autoescape(["html", "xml"]),
)

_TEMPLATE_MAP = {
    "default": "cover_letter_default.html",
    "modern_letter": "cover_letter_modern.html",
    "serif_letter": "cover_letter_serif.html",
}


def _format_generated_at(value: str | None) -> str:
    if not value:
        return ""
    try:
        normalized = value.replace("Z", "+00:00")
        return datetime.fromisoformat(normalized).strftime("%d %b %Y")
    except ValueError:
        return value


def _split_paragraphs(value: str | None) -> List[str]:
    if not value:
        return []
    paragraphs = [part.strip() for part in value.replace("\r\n", "\n").split("\n\n")]
    cleaned = [" ".join(line.strip() for line in part.splitlines() if line.strip()) for part in paragraphs]
    return [part for part in cleaned if part]


def build_cover_letter_preview_data(item: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": item.get("id"),
        "full_name": item.get("full_name") or "Candidate",
        "target_role": item.get("target_role") or "",
        "company_name": item.get("company_name") or "",
        "generated_at": _format_generated_at(item.get("created_at")),
        "paragraphs": _split_paragraphs(item.get("cover_letter")),
        "cover_letter": item.get("cover_letter") or "",
    }


def normalize_cover_letter_template_id(template_id: str | None) -> str:
    if template_id in _TEMPLATE_MAP:
        return str(template_id)
    return "default"


def render_cover_letter_html(item: Dict[str, Any], template_id: str | None = None) -> str:
    template = _env.get_template(_TEMPLATE_MAP[normalize_cover_letter_template_id(template_id)])
    return template.render(letter=build_cover_letter_preview_data(item))
