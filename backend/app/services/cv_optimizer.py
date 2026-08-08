from __future__ import annotations
import json
import re
from typing import Any, Dict, List
from groq import Groq
from app.core.config import get_settings
from app.services.skill_suggester import suggest_skills
from app.utils.text_cleaner import clean_text
from app.utils.validators import has_hallucinated_sections


_section_re = re.compile(r"^(summary|experience|education|skills|projects|certifications)\b", re.I)


def _basic_structure(text: str) -> Dict[str, Any]:
    sections: Dict[str, List[str]] = {}
    current = "summary"
    sections[current] = []

    for line in (text or "").split("\n"):
        line_stripped = line.strip()
        if not line_stripped:
            continue
        m = _section_re.match(line_stripped)
        if m:
            current = m.group(1).lower()
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(line_stripped)

    return {k: "\n".join(v).strip() for k, v in sections.items() if v}


def _fallback_optimize(text: str, job_description: str | None) -> Dict[str, Any]:
    structured = _basic_structure(text)
    suggested = suggest_skills(text, job_description)
    improvements = []
    if len(text.split()) > 600:
        improvements.append("Condense long sections and prioritize impact-focused bullets")
    if not re.search(r"\d", text):
        improvements.append("Add measurable results where possible (percentages, counts, time saved)")
    return {
        "optimized_cv_text": text,
        "structured_cv": structured,
        "suggested_skills": suggested,
        "improvements": improvements,
        "confidence": 0.55,
    }


def _groq_client() -> Groq:
    settings = get_settings()
    return Groq(api_key=settings.groq_api_key)


async def optimize_cv(text: str, job_description: str | None = None) -> Dict[str, Any]:
    settings = get_settings()
    cleaned = clean_text(text)
    if not settings.groq_api_key:
        return _fallback_optimize(cleaned, job_description)

    prompt = (
        "You are a CV optimization assistant. Improve clarity, bullet points, and impact while preserving facts. "
        "Do NOT invent companies, roles, dates, or achievements. Only rewrite existing content. "
        "Return strict JSON with keys: optimized_cv_text, structured_cv, suggested_skills, improvements, confidence. "
        "structured_cv should be an object with sections. suggested_skills must be inferred and clearly suggested. "
        "If unsure, keep original wording."
    )

    user_content = f"CV TEXT:\n{cleaned}\n\nJOB DESCRIPTION (optional):\n{job_description or ''}"

    try:
        client = _groq_client()
        completion = client.chat.completions.create(
            model=settings.groq_model,
            messages=[
                {"role": "system", "content": prompt},
                {"role": "user", "content": user_content},
            ],
            temperature=0.2,
            max_completion_tokens=1024,
            top_p=1,
            stream=False,
        )
        content = completion.choices[0].message.content
        parsed = json.loads(content)
    except Exception:
        return _fallback_optimize(cleaned, job_description)

    optimized_text = clean_text(parsed.get("optimized_cv_text", ""))
    structured_cv = parsed.get("structured_cv", {}) or {}
    suggested = parsed.get("suggested_skills", []) or []
    improvements = parsed.get("improvements", []) or []
    confidence = float(parsed.get("confidence", 0.6))

    allowed_sections = _basic_structure(cleaned).keys()
    if has_hallucinated_sections(cleaned, optimized_text, allowed_sections):
        return _fallback_optimize(cleaned, job_description)

    return {
        "optimized_cv_text": optimized_text or cleaned,
        "structured_cv": structured_cv,
        "suggested_skills": suggested,
        "improvements": improvements,
        "confidence": max(0.0, min(1.0, confidence)),
    }
