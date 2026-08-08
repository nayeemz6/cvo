from __future__ import annotations

import json
import re
from typing import Any

from groq import Groq
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.schemas.cv_analysis_schema import (
    AdditionalSections,
    NormalizedCV,
    NormalizedCertification,
    NormalizedEducation,
    NormalizedPersonalInfo,
    NormalizedProject,
    NormalizedSkills,
    NormalizedWorkExperience,
)
from app.services.cv_analysis_common import clean_item, unique_preserve


class AINormalizedCVResponse(BaseModel):
    normalized_cv: NormalizedCV
    warnings: list[str] = Field(default_factory=list)


class CVAIParserService:
    def __init__(self) -> None:
        self._settings = get_settings()

    def available(self) -> bool:
        return bool(self._settings.groq_api_key)

    def _groq_client(self) -> Groq:
        return Groq(api_key=self._settings.groq_api_key)

    def _parse_json_content(self, content: Any) -> dict[str, Any] | None:
        if not isinstance(content, str):
            return None

        raw = content.strip()
        candidates = [raw]

        if raw.startswith("```"):
            fenced = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE | re.DOTALL).strip()
            if fenced:
                candidates.append(fenced)

        start = raw.find("{")
        end = raw.rfind("}")
        if start != -1 and end != -1 and end > start:
            candidates.append(raw[start : end + 1])

        for candidate in candidates:
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                continue
        return None

    def parse_raw_cv_text(self, raw_cv_text: str, heuristic_cv: NormalizedCV) -> tuple[NormalizedCV | None, list[str]]:
        if not self.available() or not raw_cv_text.strip():
            return None, []

        fallback = {
            "normalized_cv": heuristic_cv.model_dump(),
            "warnings": ["AI parser unavailable; heuristic parser used."],
        }
        system = (
            "You are a CV parsing engine. Convert raw CV text into strict JSON. "
            "Use only evidence present in the CV text. Do not invent employers, skills, projects, dates, education, or certifications. "
            "If uncertain, leave fields null or arrays empty and add a warning. "
            "Return JSON with keys normalized_cv and warnings. "
            "normalized_cv must match this structure exactly: "
            "{personal_info, professional_summary, skills, work_experience, projects, education, certifications, additional_sections, parser_warnings}. "
            "work_experience/projects/education/certifications entries must include ids. "
            "skills must separate technical_skills, soft_skills, tools, languages, frameworks, databases, cloud, certifications."
        )
        user = (
            "Parse this CV into structured JSON.\n\n"
            f"Raw CV text:\n{raw_cv_text[:18000]}\n\n"
            "Heuristic parser draft for reference only:\n"
            f"{json.dumps(heuristic_cv.model_dump(), ensure_ascii=False)[:12000]}"
        )

        try:
            client = self._groq_client()
            completion = client.chat.completions.create(
                model=self._settings.groq_model,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                temperature=0.1,
                max_completion_tokens=2200,
                top_p=1,
                stream=False,
            )
            content = completion.choices[0].message.content
            parsed = self._parse_json_content(content)
            if not parsed:
                return None, ["AI parser returned invalid JSON; heuristic parser used."]
            normalized = self._coerce_ai_response(parsed)
            return normalized.normalized_cv, normalized.warnings
        except Exception:
            return None, ["AI parser request failed; heuristic parser used."]

    def _coerce_ai_response(self, payload: dict[str, Any]) -> AINormalizedCVResponse:
        raw_cv = payload.get("normalized_cv")
        if not isinstance(raw_cv, dict):
            raw_cv = payload
        normalized = self._normalize_ai_cv_dict(raw_cv)
        warnings = payload.get("warnings") if isinstance(payload.get("warnings"), list) else []
        normalized_cv = NormalizedCV.model_validate(normalized)
        return AINormalizedCVResponse(normalized_cv=normalized_cv, warnings=[clean_item(item) for item in warnings if clean_item(str(item))])

    def _normalize_ai_cv_dict(self, data: dict[str, Any]) -> dict[str, Any]:
        personal = data.get("personal_info") if isinstance(data.get("personal_info"), dict) else {}
        skills = data.get("skills") if isinstance(data.get("skills"), dict) else {}
        additional = data.get("additional_sections") if isinstance(data.get("additional_sections"), dict) else {}

        work_experience = [self._normalize_experience_item(item, idx) for idx, item in enumerate(self._as_list(data.get("work_experience")), start=1)]
        projects = [self._normalize_project_item(item, idx) for idx, item in enumerate(self._as_list(data.get("projects")), start=1)]
        education = [self._normalize_education_item(item, idx) for idx, item in enumerate(self._as_list(data.get("education")), start=1)]
        certifications = [self._normalize_certification_item(item, idx) for idx, item in enumerate(self._as_list(data.get("certifications")), start=1)]

        return {
            "personal_info": NormalizedPersonalInfo(
                full_name=self._value(personal.get("full_name")),
                email=self._value(personal.get("email")),
                phone=self._value(personal.get("phone")),
                location=self._value(personal.get("location")),
                linkedin=self._value(personal.get("linkedin")),
                portfolio=self._value(personal.get("portfolio")),
                website=self._value(personal.get("website")),
            ).model_dump(),
            "professional_summary": self._value(data.get("professional_summary")),
            "skills": NormalizedSkills(
                technical_skills=self._string_list(skills.get("technical_skills")),
                soft_skills=self._string_list(skills.get("soft_skills")),
                tools=self._string_list(skills.get("tools")),
                languages=self._string_list(skills.get("languages")),
                frameworks=self._string_list(skills.get("frameworks")),
                databases=self._string_list(skills.get("databases")),
                cloud=self._string_list(skills.get("cloud")),
                certifications=self._string_list(skills.get("certifications")),
            ).model_dump(),
            "work_experience": work_experience,
            "projects": projects,
            "education": education,
            "certifications": certifications,
            "additional_sections": AdditionalSections(
                awards=self._string_list(additional.get("awards")),
                publications=self._string_list(additional.get("publications")),
                volunteering=self._string_list(additional.get("volunteering")),
                interests=self._string_list(additional.get("interests")),
                custom_sections=self._custom_sections(additional.get("custom_sections")),
            ).model_dump(),
            "parser_warnings": self._string_list(data.get("parser_warnings")),
        }

    def _normalize_experience_item(self, item: Any, index: int) -> dict[str, Any]:
        entry = item if isinstance(item, dict) else {}
        return NormalizedWorkExperience(
            id=self._value(entry.get("id")) or f"exp_{index}",
            company=self._value(entry.get("company")),
            job_title=self._value(entry.get("job_title")),
            employment_type=self._value(entry.get("employment_type")),
            location=self._value(entry.get("location")),
            start_date=self._value(entry.get("start_date")),
            end_date=self._value(entry.get("end_date")),
            is_current=bool(entry.get("is_current")),
            bullets=self._string_list(entry.get("bullets")),
            technologies=self._string_list(entry.get("technologies")),
            achievements=self._string_list(entry.get("achievements")),
            raw_text=self._value(entry.get("raw_text")),
        ).model_dump()

    def _normalize_project_item(self, item: Any, index: int) -> dict[str, Any]:
        entry = item if isinstance(item, dict) else {}
        return NormalizedProject(
            id=self._value(entry.get("id")) or f"proj_{index}",
            name=self._value(entry.get("name")),
            role=self._value(entry.get("role")),
            start_date=self._value(entry.get("start_date")),
            end_date=self._value(entry.get("end_date")),
            description=self._value(entry.get("description")),
            bullets=self._string_list(entry.get("bullets")),
            technologies=self._string_list(entry.get("technologies")),
            link=self._value(entry.get("link")),
        ).model_dump()

    def _normalize_education_item(self, item: Any, index: int) -> dict[str, Any]:
        entry = item if isinstance(item, dict) else {}
        return NormalizedEducation(
            id=self._value(entry.get("id")) or f"edu_{index}",
            institution=self._value(entry.get("institution")),
            degree=self._value(entry.get("degree")),
            field_of_study=self._value(entry.get("field_of_study")),
            start_date=self._value(entry.get("start_date")),
            end_date=self._value(entry.get("end_date")),
            grade=self._value(entry.get("grade")),
            location=self._value(entry.get("location")),
        ).model_dump()

    def _normalize_certification_item(self, item: Any, index: int) -> dict[str, Any]:
        entry = item if isinstance(item, dict) else {}
        return NormalizedCertification(
            id=self._value(entry.get("id")) or f"cert_{index}",
            name=self._value(entry.get("name")),
            issuer=self._value(entry.get("issuer")),
            issue_date=self._value(entry.get("issue_date")),
            expiry_date=self._value(entry.get("expiry_date")),
            credential_id=self._value(entry.get("credential_id")),
        ).model_dump()

    def _custom_sections(self, value: Any) -> dict[str, list[str]]:
        if not isinstance(value, dict):
            return {}
        output: dict[str, list[str]] = {}
        for key, items in value.items():
            cleaned_key = clean_item(str(key))
            cleaned_items = self._string_list(items)
            if cleaned_key and cleaned_items:
                output[cleaned_key] = cleaned_items
        return output

    def _string_list(self, value: Any) -> list[str]:
        if value is None:
            return []
        if isinstance(value, list):
            return unique_preserve(str(item) for item in value if clean_item(str(item)))
        if isinstance(value, str):
            return unique_preserve(re.split(r"\r?\n|[|•;,]", value))
        return [clean_item(str(value))] if clean_item(str(value)) else []

    def _value(self, value: Any) -> str | None:
        cleaned = clean_item(str(value)) if value is not None else ""
        return cleaned or None

    def _as_list(self, value: Any) -> list[Any]:
        if isinstance(value, list):
            return value
        return []
