from __future__ import annotations

import re

from app.schemas.cv_analysis_schema import ClassifiedRequirementItem, ConfidenceLabel, JobAnalysis
from app.services.cv_analysis_common import (
    ACTION_VERBS,
    CERTIFICATION_TERMS,
    INDUSTRY_TERMS,
    SOFT_SKILLS,
    clean_item,
    extract_known_terms,
    infer_industry,
    split_lines,
    unique_preserve,
)

SENIORITY_PATTERNS = {
    "intern": "Intern",
    "junior": "Junior",
    "mid": "Mid-level",
    "senior": "Senior",
    "lead": "Lead",
    "principal": "Principal",
    "manager": "Manager",
    "director": "Director",
    "head of": "Head",
}

EMPLOYMENT_TYPE_TERMS = {
    "full-time": "Full-time",
    "heltid": "Full-time",
    "part-time": "Part-time",
    "deltid": "Part-time",
    "contract": "Contract",
    "temporary": "Temporary",
    "internship": "Internship",
    "freelance": "Freelance",
}

REQUIREMENT_SPLITTER = re.compile(r",|/| and | or ", re.I)
ROLE_TITLE_PATTERNS = (
    re.compile(r"(?im)^\s*(?:job title|role|position)\s*:\s*(.+)$"),
    re.compile(r"(?im)^\s*([A-Z][A-Za-z0-9/& ,()+-]{3,60})\s*$"),
)
COMPANY_PATTERNS = (
    re.compile(r"(?im)^\s*(?:company|employer)\s*:\s*(.+)$"),
    re.compile(r"(?i)\bjoin\s+([A-Z][A-Za-z0-9&.,' -]{2,})"),
    re.compile(r"(?i)\bat\s+([A-Z][A-Za-z0-9&.,' -]{2,})"),
)
ROLE_BLACKLIST_TERMS = {
    "your new company",
    "company name",
    "new company",
    "department",
    "employment type",
    "location",
    "reporting to",
    "compensation",
    "description",
    "job description",
    "responsibilities",
    "requirements",
    "job benefits",
}
COMPANY_BLACKLIST_TERMS = {
    "your new company",
    "company name",
    "new company",
}
GENERIC_REQUIREMENT_TERMS = {
    "build",
    "develop",
    "design",
    "deliver",
    "lead",
    "manage",
    "support",
    "work",
    "using",
    "ability",
    "strong",
    "experience",
    "knowledge",
    "skills",
    "responsible",
}

NON_SKILL_PHRASES = {
    "other duties as required",
    "other duties as assigned",
    "ad hoc duties",
    "any other duties as required",
}


def extract_job_requirements(job_description: str, target_role: str | None = None) -> JobAnalysis:
    text = job_description.strip()
    lines = split_lines(text)
    lowered = text.lower()
    sections = _split_job_sections(lines)

    responsibilities = _classify_items(_extract_responsibilities(lines, sections))
    required_skills = _classify_items(_extract_requirement_bucket(lines, text, sections, preferred=False))
    preferred_skills = _classify_items(_extract_requirement_bucket(lines, text, sections, preferred=True))
    known = extract_known_terms(text)

    required_tools = _classify_items(_items_by_source(known.get("tools", []), lines, text))
    required_frameworks = _classify_items(_items_by_source(known.get("frameworks", []), lines, text))
    required_languages = _classify_items(_items_by_source(known.get("languages", []), lines, text))
    required_cloud = _classify_items(_items_by_source(known.get("cloud", []), lines, text))
    required_databases = _classify_items(_items_by_source(known.get("databases", []), lines, text))
    soft_skills = _classify_items(_items_by_source(_extract_soft_skills(text), lines, text))
    certifications = _classify_items(_items_by_source(_extract_certifications(text), lines, text))
    education_requirements = _classify_items(_extract_education_requirements(lines))
    experience_requirements = _classify_items(_extract_experience_requirements(lines))

    explicit_required = {item.value.casefold() for item in required_skills}
    preferred_skills = [
        item for item in preferred_skills if item.value.casefold() not in explicit_required
    ]

    keywords = _classify_items(
        unique_preserve(
            [item.value for item in required_skills]
            + [item.value for item in preferred_skills]
            + [item.value for item in required_tools]
            + [item.value for item in required_frameworks]
            + [item.value for item in required_languages]
            + [item.value for item in required_cloud]
            + [item.value for item in required_databases]
            + [item.value for item in soft_skills]
        )
    )
    action_verbs = unique_preserve(_extract_action_verbs(text))
    domain_terms = unique_preserve(_extract_domain_terms(text))
    warnings = _build_extraction_warnings(text, required_skills, responsibilities)

    extracted_role_title = _extract_target_role_title(text, lines)
    role_title = extracted_role_title or target_role
    job_summary = _build_job_summary(role_title, responsibilities, required_skills, soft_skills)

    return JobAnalysis(
        target_role_title=role_title,
        seniority_level=_extract_seniority(text, extracted_role_title),
        company_name=_extract_company_name(text),
        employment_type=_extract_employment_type(lowered),
        industry_domain=infer_industry(text),
        responsibilities=responsibilities,
        required_skills=required_skills,
        preferred_skills=preferred_skills,
        required_tools=required_tools,
        required_frameworks=required_frameworks,
        required_languages=required_languages,
        required_cloud=required_cloud,
        required_databases=required_databases,
        soft_skills=soft_skills,
        certifications=certifications,
        education_requirements=education_requirements,
        experience_requirements=experience_requirements,
        keywords=keywords,
        action_verbs=action_verbs,
        domain_terms=domain_terms,
        job_summary=job_summary,
        extraction_warnings=warnings,
    )


def _extract_target_role_title(text: str, lines: list[str] | None = None) -> str | None:
    header_lines = lines or split_lines(text)
    for line in header_lines[:5]:
        raw_candidate = clean_item(line)
        if not raw_candidate:
            continue
        pipe_parts = [clean_item(part) for part in raw_candidate.split("|") if clean_item(part)]
        candidates = pipe_parts[:1] if pipe_parts else [raw_candidate]
        for candidate in candidates:
            if not candidate or ":" in candidate:
                continue
            lowered = candidate.lower()
            if lowered in ROLE_BLACKLIST_TERMS:
                continue
            if any(
                token in lowered
                for token in (
                    "description",
                    "responsibilities",
                    "benefits",
                    "expertise",
                    "department",
                    "location",
                    "company",
                    "compensation",
                    "salary",
                    "return",
                    "what you'll",
                )
            ):
                continue
            if 1 <= len(candidate.split()) <= 6:
                return candidate
    for pattern in ROLE_TITLE_PATTERNS:
        match = pattern.search(text)
        if match:
            candidate = clean_item(match.group(1))
            lowered = candidate.lower()
            if lowered in ROLE_BLACKLIST_TERMS:
                continue
            if "|" in candidate:
                candidate = clean_item(candidate.split("|", 1)[0])
                lowered = candidate.lower()
            if len(candidate.split()) <= 8 and not lowered.startswith(("about", "responsibilities", "requirements")) and ":" not in candidate:
                return candidate
    return None


def _extract_company_name(text: str) -> str | None:
    for pattern in COMPANY_PATTERNS:
        match = pattern.search(text)
        if match:
            candidate = clean_item(match.group(1))
            if candidate and candidate.lower() not in COMPANY_BLACKLIST_TERMS:
                return candidate
    return None


def _extract_seniority(text: str, role_title: str | None = None) -> str | None:
    candidate_text = f"{role_title or ''} {text.splitlines()[0] if text else ''}".lower()
    for key, value in SENIORITY_PATTERNS.items():
        if key in candidate_text:
            return value
    return None


def _extract_employment_type(text: str) -> str | None:
    for key, value in EMPLOYMENT_TYPE_TERMS.items():
        if key in text:
            return value
    return None


def _extract_responsibilities(lines: list[str], sections: dict[str, list[str]]) -> list[str]:
    items: list[str] = []
    source_lines = sections.get("responsibilities") or sections.get("description") or lines
    for line in source_lines:
        lowered = line.lower()
        if _is_job_heading(line):
            continue
        if line.startswith(("-", "•")) or lowered.startswith(("responsible for", "you will", "you'll", "duties include")):
            items.append(clean_item(line))
            continue
        if any(verb in lowered for verb in ACTION_VERBS) and len(line.split()) >= 6:
            items.append(clean_item(line))
    return unique_preserve(items[:12])


def _extract_requirement_bucket(lines: list[str], text: str, sections: dict[str, list[str]], preferred: bool) -> list[str]:
    bucket: list[str] = []
    markers = ("preferred", "nice to have", "bonus", "desirable") if preferred else ("required", "must", "essential")
    opposite_markers = ("preferred", "nice to have", "bonus", "desirable") if not preferred else ("required", "must", "essential")
    source_lines = sections.get("skills") or sections.get("requirements") or lines
    for line in source_lines:
        lowered = line.lower()
        if _is_job_heading(line):
            continue
        if any(marker in lowered for marker in markers):
            bucket.extend(
                part
                for part in _split_requirement_line(line)
                if not re.search(r"\b\d+\+?\s+years?\b", part.lower())
            )
        elif not preferred and line.startswith(("-", "•")) and not any(marker in lowered for marker in opposite_markers):
            if any(term in lowered for term in ("experience", "knowledge", "proficient", "skill", "familiar", "understanding")):
                bucket.extend(
                    part
                    for part in _split_requirement_line(line)
                    if not re.search(r"\b\d+\+?\s+years?\b", part.lower())
                )
    if not bucket and not preferred:
        known = extract_known_terms(text)
        bucket.extend(
            unique_preserve(
                known.get("tools", [])
                + known.get("frameworks", [])
                + known.get("languages", [])
                + known.get("databases", [])
                + known.get("cloud", [])
            )
        )
    return unique_preserve(bucket)[:24]


def _split_requirement_line(value: str) -> list[str]:
    stripped = clean_item(value)
    stripped = re.sub(r"(?i)^(required|must have|must|essential|preferred|nice to have|bonus|desirable)\s*[:\-]?\s*", "", stripped)
    stripped = re.sub(r"(?i)^[A-Z][A-Za-z\s&/]+:\s*", "", stripped)
    parts = [clean_item(part) for part in REQUIREMENT_SPLITTER.split(stripped) if clean_item(part)]
    cleaned_parts = [part.strip(" .:;") for part in parts]
    filtered: list[str] = []
    for part in cleaned_parts:
        if part.lower() in NON_SKILL_PHRASES:
            continue
        tokens = part.lower().split()
        if not (1 <= len(tokens) <= 5):
            continue
        if len(tokens) == 1 and (tokens[0] in ACTION_VERBS or tokens[0] in GENERIC_REQUIREMENT_TERMS):
            continue
        if tokens[0] in {"to", "for", "with"}:
            continue
        if any(token in {"department", "location", "reporting", "compensation", "description", "benefits"} for token in tokens):
            continue
        filtered.append(part)
    return filtered


def _items_by_source(items: list[str], lines: list[str], text: str) -> list[tuple[str, ConfidenceLabel]]:
    results: list[tuple[str, ConfidenceLabel]] = []
    lowered_lines = [line.lower() for line in lines]
    lowered_text = text.lower()
    for item in items:
        item_lower = item.lower()
        confidence = ConfidenceLabel.inferred
        if any(item_lower in line and any(marker in line for marker in ("required", "must", "preferred", "nice to have")) for line in lowered_lines):
            confidence = ConfidenceLabel.explicit
        elif item_lower in lowered_text:
            confidence = ConfidenceLabel.likely
        results.append((item, confidence))
    return results


def _extract_soft_skills(text: str) -> list[str]:
    lowered = text.lower()
    return unique_preserve([skill for skill in SOFT_SKILLS if skill in lowered])


def _extract_certifications(text: str) -> list[str]:
    lowered = text.lower()
    return unique_preserve([term for term in CERTIFICATION_TERMS if term in lowered])


def _extract_education_requirements(lines: list[str]) -> list[tuple[str, ConfidenceLabel]]:
    items: list[tuple[str, ConfidenceLabel]] = []
    for line in lines:
        lowered = line.lower()
        if any(term in lowered for term in ("degree", "bachelor", "master", "phd", "graduate")):
            items.append((clean_item(line), ConfidenceLabel.explicit if any(token in lowered for token in ("required", "must", "essential")) else ConfidenceLabel.likely))
    return items[:6]


def _extract_experience_requirements(lines: list[str]) -> list[tuple[str, ConfidenceLabel]]:
    items: list[tuple[str, ConfidenceLabel]] = []
    for line in lines:
        lowered = line.lower()
        if "experience" in lowered or re.search(r"\b\d+\+?\s+years?\b", lowered):
            items.append((clean_item(line), ConfidenceLabel.explicit if any(token in lowered for token in ("required", "must", "essential")) else ConfidenceLabel.likely))
    return items[:6]


def _split_job_sections(lines: list[str]) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {"_header": []}
    current = "_header"
    for line in lines:
        heading = _classify_job_heading(line)
        if heading:
            current = heading
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(line)
    return sections


def _classify_job_heading(line: str) -> str | None:
    normalized = clean_item(line).lower().rstrip(":")
    if normalized in {"key responsibilities", "responsibilities", "what's expected of you", "what is expected of you"}:
        return "responsibilities"
    if normalized in {"skills, knowledge & expertise", "skills, knowledge and expertise", "requirements", "skills and experience"}:
        return "skills"
    if normalized in {"description", "about the role", "overview"}:
        return "description"
    if normalized in {"job benefits", "benefits"}:
        return "benefits"
    return None


def _is_job_heading(line: str) -> bool:
    return _classify_job_heading(line) is not None


def _extract_action_verbs(text: str) -> list[str]:
    lowered = text.lower()
    return [verb for verb in ACTION_VERBS if re.search(rf"(?<!\w){re.escape(verb)}(?!\w)", lowered)]


def _extract_domain_terms(text: str) -> list[str]:
    lowered = text.lower()
    matched: list[str] = []
    for domain, terms in INDUSTRY_TERMS.items():
        if any(term in lowered for term in terms):
            matched.append(domain.title())
            matched.extend(term for term in terms if term in lowered)
    return unique_preserve(matched)[:20]


def _classify_items(items: list[str] | list[tuple[str, ConfidenceLabel]]) -> list[ClassifiedRequirementItem]:
    if not items:
        return []
    values: list[tuple[str, ConfidenceLabel]]
    if isinstance(items[0], tuple):
        values = list(items)  # type: ignore[arg-type]
    else:
        values = [(item, ConfidenceLabel.likely) for item in items]  # type: ignore[list-item]
    deduped: dict[str, tuple[str, ConfidenceLabel]] = {}
    for raw_value, confidence in values:
        value = clean_item(raw_value)
        value = value.strip(" .:;")
        if not value:
            continue
        key = value.casefold()
        existing = deduped.get(key)
        if existing and existing[1] == ConfidenceLabel.explicit:
            continue
        deduped[key] = (value, confidence)
    return [
        ClassifiedRequirementItem(value=value, source_confidence=confidence)
        for value, confidence in deduped.values()
    ]


def _build_job_summary(
    role_title: str | None,
    responsibilities: list[ClassifiedRequirementItem],
    required_skills: list[ClassifiedRequirementItem],
    soft_skills: list[ClassifiedRequirementItem],
) -> str:
    role_text = role_title or "the target role"
    focus = ", ".join(item.value for item in required_skills[:3])
    responsibility = responsibilities[0].value if responsibilities else "deliver the core responsibilities in the job description"
    soft = ", ".join(item.value for item in soft_skills[:2])
    if responsibilities:
        summary = f"The role targets {role_text} and emphasizes {responsibility.lower()}."
    else:
        summary = f"The role targets {role_text}."
    if focus:
        summary += f" Core requirement themes include {focus}."
    if soft:
        summary += f" Soft-skill emphasis includes {soft}."
    return summary


def _build_extraction_warnings(
    text: str,
    required_skills: list[ClassifiedRequirementItem],
    responsibilities: list[ClassifiedRequirementItem],
) -> list[str]:
    warnings: list[str] = []
    if len(text.split()) < 80:
        warnings.append("Job description is short; extracted requirements may be incomplete")
    if not required_skills:
        warnings.append("Could not confidently separate required skills from broader keywords")
    if not responsibilities:
        warnings.append("Responsibilities were inferred from general job text rather than an explicit responsibilities section")
    if "your new company" in text.lower():
        warnings.append("Job description appears to contain placeholder company text; role extraction may need review")
    return warnings
