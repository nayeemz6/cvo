from __future__ import annotations

import re
from typing import Any, Iterable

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
from app.services.cv_ai_parser import CVAIParserService
from app.services.cv_analysis_common import (
    CERTIFICATION_TERMS,
    GITHUB_RE,
    LINKEDIN_RE,
    clean_item,
    detect_date_range,
    extract_emails,
    extract_known_terms,
    extract_phone,
    extract_urls,
    split_bullets,
    split_inline_items,
    split_lines,
    unique_preserve,
)

SECTION_HEADINGS = {
    "summary": {
        "summary",
        "professional summary",
        "profile",
        "professional profile",
        "profile summary",
        "about me",
        "personal profile",
        "executive summary",
        "career summary",
        "career profile",
        "objective",
        "career objective",
    },
    "skills": {
        "skills",
        "technical skills",
        "core skills",
        "skills & tools",
        "skills & abilities",
        "skills and abilities",
        "core competencies",
        "competencies",
        "technical proficiencies",
        "technical expertise",
        "areas of expertise",
        "expertise",
    },
    "experience": {
        "experience",
        "work experience",
        "professional experience",
        "employment history",
        "career history",
        "work history",
        "professional background",
        "research experience",
        "relevant experience",
    },
    "projects": {"projects", "selected projects", "project experience", "project portfolio", "relevant projects"},
    "education": {"education", "academic background", "academic qualifications", "education and training", "qualifications"},
    "certifications": {"certifications", "licenses", "licences", "certificates", "professional certifications"},
    "awards": {"awards", "honors", "honours", "achievements"},
    "publications": {"publications", "research", "research publications"},
    "volunteering": {"volunteering", "volunteer experience", "community involvement"},
    "interests": {"interests", "activities and interests", "hobbies", "personal interests"},
    "languages": {"languages", "language proficiency"},
}

DEGREE_HINTS = {"bachelor", "master", "phd", "msc", "bsc", "mba", "ba", "bs", "degree", "diploma"}
MAJOR_SECTION_KEYS = {"summary", "skills", "experience", "projects", "education", "certifications"}
CUSTOM_HEADING_KEYWORDS = {
    "summary",
    "profile",
    "snapshot",
    "highlights",
    "competencies",
    "expertise",
    "strengths",
    "achievements",
    "awards",
    "honors",
    "honours",
    "publications",
    "research",
    "volunteering",
    "hobbies",
    "interests",
    "languages",
    "training",
    "qualifications",
    "certifications",
    "licenses",
    "licences",
    "leadership",
    "portfolio",
}

_ai_parser_service = CVAIParserService()


def normalize_cv_input(raw_cv_text: str | None = None, structured_cv: dict[str, Any] | None = None) -> NormalizedCV:
    warnings: list[str] = []
    parser_source = "structured" if structured_cv else "heuristic"
    if structured_cv:
        normalized = _normalize_structured_cv(structured_cv, warnings)
    else:
        normalized = _normalize_raw_cv_text(raw_cv_text or "", warnings)
        ai_normalized, ai_warnings = _ai_parser_service.parse_raw_cv_text(raw_cv_text or "", normalized)
        if ai_normalized:
            normalized = _merge_normalized_cvs(ai_normalized, normalized)
            warnings.append("AI-assisted CV parsing applied; review ambiguous fields before final use.")
            parser_source = "hybrid_ai"
        warnings.extend(ai_warnings)
    normalized.parser_warnings = unique_preserve([*normalized.parser_warnings, *warnings])
    normalized.parser_source = parser_source
    (
        normalized.parser_confidence_score,
        normalized.parser_section_confidence,
        normalized.low_confidence_sections,
        normalized.review_recommendations,
    ) = _compute_parser_confidence(normalized)
    return normalized


def _normalize_structured_cv(data: dict[str, Any], warnings: list[str]) -> NormalizedCV:
    personal_source = _as_dict(data.get("personal_info")) or data
    target_source = _as_dict(data.get("target")) or {}
    skills_source = data.get("skills") or {}
    experience_source = data.get("work_experience") or data.get("experience") or []
    project_source = data.get("projects") or []
    education_source = data.get("education") or []
    certification_source = data.get("certifications") or []
    additional_source = data.get("additional_sections") or {}

    personal_info = NormalizedPersonalInfo(
        full_name=_first_value(personal_source, "full_name", "name"),
        email=_first_value(personal_source, "email"),
        phone=_first_value(personal_source, "phone"),
        location=_first_value(personal_source, "location"),
        linkedin=_first_value(personal_source, "linkedin"),
        portfolio=_first_value(personal_source, "portfolio"),
        website=_first_value(personal_source, "website", "github"),
    )
    summary = _first_value(data, "professional_summary", "summary") or _first_value(target_source, "summary")
    normalized_skills = _normalize_skills(skills_source, warnings, source_summary=summary)

    work_experience = []
    for idx, item in enumerate(_as_list(experience_source), start=1):
        entry = _as_dict(item)
        bullets = split_bullets(entry.get("bullets") or entry.get("details") or entry.get("raw_text"))
        tech_terms = unique_preserve(_as_list(entry.get("technologies")) + extract_known_terms("\n".join(bullets)).get("tools", []))
        start_date, end_date, is_current = _extract_dates_from_dict(entry)
        work_experience.append(
            NormalizedWorkExperience(
                id=str(entry.get("id") or f"exp_{idx}"),
                company=_first_value(entry, "company"),
                job_title=_first_value(entry, "job_title", "role", "title"),
                employment_type=_first_value(entry, "employment_type", "type"),
                location=_first_value(entry, "location"),
                start_date=start_date,
                end_date=end_date,
                is_current=bool(entry.get("is_current")) or is_current,
                bullets=bullets,
                technologies=tech_terms,
                achievements=[bullet for bullet in bullets if re.search(r"\b\d", bullet)],
                raw_text=_compose_raw_entry_text(entry, bullets),
            )
        )

    projects = []
    for idx, item in enumerate(_as_list(project_source), start=1):
        entry = _as_dict(item)
        bullets = split_bullets(entry.get("bullets") or entry.get("description"))
        projects.append(
            NormalizedProject(
                id=str(entry.get("id") or f"proj_{idx}"),
                name=_first_value(entry, "name", "title"),
                role=_first_value(entry, "role"),
                start_date=_first_value(entry, "start_date"),
                end_date=_first_value(entry, "end_date"),
                description=_first_value(entry, "description"),
                bullets=bullets,
                technologies=unique_preserve(_as_list(entry.get("technologies")) + _collect_known_terms(entry)),
                link=_first_value(entry, "link", "url"),
            )
        )

    education = []
    for idx, item in enumerate(_as_list(education_source), start=1):
        entry = _as_dict(item)
        start_date, end_date, _ = _extract_dates_from_dict(entry)
        education.append(
            NormalizedEducation(
                id=str(entry.get("id") or f"edu_{idx}"),
                institution=_first_value(entry, "institution", "school"),
                degree=_first_value(entry, "degree"),
                field_of_study=_first_value(entry, "field_of_study", "field"),
                start_date=start_date,
                end_date=end_date,
                grade=_first_value(entry, "grade"),
                location=_first_value(entry, "location"),
            )
        )

    certifications = []
    for idx, item in enumerate(_as_list(certification_source), start=1):
        entry = _as_dict(item)
        certifications.append(
            NormalizedCertification(
                id=str(entry.get("id") or f"cert_{idx}"),
                name=_first_value(entry, "name", "title"),
                issuer=_first_value(entry, "issuer"),
                issue_date=_first_value(entry, "issue_date"),
                expiry_date=_first_value(entry, "expiry_date"),
                credential_id=_first_value(entry, "credential_id"),
            )
        )

    additional_sections = _normalize_additional_sections(additional_source)

    if not work_experience:
        warnings.append("No work experience entries were provided in structured CV input")
    if not education:
        warnings.append("No education entries were provided in structured CV input")
    if not personal_info.full_name:
        warnings.append("Could not determine candidate full name from structured CV input")

    return NormalizedCV(
        personal_info=personal_info,
        professional_summary=summary,
        skills=normalized_skills,
        work_experience=work_experience,
        projects=projects,
        education=education,
        certifications=certifications,
        additional_sections=additional_sections,
        parser_warnings=[],
        parser_source="structured",
        parser_confidence_score=0,
        parser_section_confidence={},
        low_confidence_sections=[],
        review_recommendations=[],
    )


def _normalize_raw_cv_text(text: str, warnings: list[str]) -> NormalizedCV:
    cleaned_text = text.strip()
    sections = _split_sections(cleaned_text)
    header_text = sections.pop("_header", cleaned_text)
    header_lines = split_lines(header_text)
    personal_info = _parse_personal_info(header_lines)
    summary = _extract_summary(sections, header_lines)
    skills = _parse_skills_from_text(_collect_skill_text(sections), warnings)
    experience = _parse_experience_section(sections.get("experience", ""), warnings)
    projects = _parse_projects_section(sections.get("projects", ""), warnings)
    education = _parse_education_section(sections.get("education", ""), warnings)
    certifications = _parse_certifications_section(sections.get("certifications", ""), warnings)
    language_items = _parse_list_section(sections.get("languages"))
    if language_items:
        skills.languages = unique_preserve(skills.languages + language_items)
    additional_sections = AdditionalSections(
        awards=_parse_list_section(sections.get("awards")),
        publications=_parse_list_section(sections.get("publications")),
        volunteering=_parse_list_section(sections.get("volunteering")),
        interests=_parse_interests(sections.get("interests")),
        custom_sections=_collect_custom_sections(sections),
    )

    if "projects" not in sections and "experience" in sections and "project" in sections.get("experience", "").lower():
        warnings.append("Could not confidently separate projects from work experience")
    if any(not item.start_date for item in experience):
        warnings.append("Dates missing for one or more roles")
    if sum(len(getattr(skills, field)) for field in NormalizedSkills.model_fields) == 0 and sections.get("skills"):
        warnings.append("Skills inferred from free text may require confirmation")

    return NormalizedCV(
        personal_info=personal_info,
        professional_summary=summary,
        skills=skills,
        work_experience=experience,
        projects=projects,
        education=education,
        certifications=certifications,
        additional_sections=additional_sections,
        parser_warnings=[],
        parser_source="heuristic",
        parser_confidence_score=0,
        parser_section_confidence={},
        low_confidence_sections=[],
        review_recommendations=[],
    )


def _split_sections(text: str) -> dict[str, str]:
    result: dict[str, str] = {}
    lines = text.splitlines()
    current = "_header"
    buffer: list[str] = []
    for line in lines:
        normalized = _normalize_heading(line)
        matched = next((key for key, aliases in SECTION_HEADINGS.items() if normalized in aliases), None)
        if matched and _is_explicit_section_heading(line, normalized):
            result[current] = "\n".join(buffer).strip()
            current = matched
            buffer = []
            continue
        if current != "skills" and _looks_like_custom_heading(line) and not _looks_like_name_header(line, current, buffer):
            result[current] = "\n".join(buffer).strip()
            current = f"custom:{normalized or clean_item(line).lower()}"
            buffer = []
            continue
        buffer.append(line)
    result[current] = "\n".join(buffer).strip()
    return result


def _normalize_heading(value: str) -> str:
    normalized = clean_item(value).lower().rstrip(":")
    normalized = normalized.rstrip(".")
    normalized = normalized.replace("&", " and ")
    normalized = re.sub(r"[^\w\s/+-]", " ", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return normalized


def _is_explicit_section_heading(line: str, normalized: str) -> bool:
    candidate = clean_item(line)
    if not candidate or candidate.startswith(("●", "•", "-")):
        return False
    if candidate.endswith(".") and not candidate.endswith(":"):
        return False
    if detect_date_range(candidate)[0]:
        return False
    if len(normalized.split()) > 5:
        return False
    return _looks_like_heading(candidate) or normalized in {alias for aliases in SECTION_HEADINGS.values() for alias in aliases}


def _looks_like_heading(value: str) -> bool:
    candidate = clean_item(value)
    if not candidate or len(candidate) > 60:
        return False
    if detect_date_range(candidate)[0] or "@" in candidate or re.search(r"https?://|www\.", candidate, re.I):
        return False
    lowered = candidate.lower()
    if any(token in lowered for token in ("present", "current")) and len(candidate.split()) > 4:
        return False
    words = re.findall(r"[A-Za-z][A-Za-z&/+-]*", candidate)
    if not words or len(words) > 6:
        return False
    uppercase_words = sum(1 for word in words if word.isupper())
    title_words = sum(1 for word in words if word[:1].isupper())
    has_heading_suffix = candidate.endswith(":")
    return has_heading_suffix or uppercase_words == len(words) or title_words == len(words)


def _looks_like_custom_heading(value: str) -> bool:
    candidate = clean_item(value)
    if not _looks_like_heading(candidate):
        return False
    lowered = candidate.lower()
    return any(keyword in lowered for keyword in CUSTOM_HEADING_KEYWORDS)


def _looks_like_name_header(value: str, current: str, buffer: list[str]) -> bool:
    candidate = clean_item(value)
    if current != "_header":
        return False
    if buffer:
        return False
    words = candidate.split()
    if not words or len(words) > 4:
        return False
    if any(char.isdigit() for char in candidate):
        return False
    lowered = candidate.lower()
    if any(token in lowered for token in ("summary", "profile", "experience", "education", "skills", "project")):
        return False
    return all(word[:1].isupper() for word in words if word)


def _extract_summary(sections: dict[str, str], header_lines: list[str]) -> str | None:
    explicit = "\n".join(split_lines(sections.get("summary", ""))).strip()
    if explicit:
        return explicit
    for key, value in sections.items():
        if not key.startswith("custom:"):
            continue
        heading = key.split("custom:", 1)[1]
        if any(token in heading for token in ("summary", "profile", "snapshot", "objective")):
            candidate = "\n".join(split_lines(value)).strip()
            if candidate:
                return candidate
    for line in header_lines[1:]:
        candidate = clean_item(line)
        if not candidate:
            continue
        if any(token in candidate.lower() for token in ("@", "linkedin", "github", "www.", "http")):
            continue
        if detect_date_range(candidate)[0]:
            continue
        if len(candidate.split()) >= 8:
            return candidate
    return None


def _collect_skill_text(sections: dict[str, str]) -> str:
    values = [sections.get("skills", "")]
    for key, value in sections.items():
        if key.startswith("custom:"):
            heading = key.split("custom:", 1)[1]
            if heading in {
                "core competencies",
                "competencies",
                "expertise",
                "areas of expertise",
                "technical proficiencies",
                "technical expertise",
                "tools",
            }:
                values.append(value)
    return "\n".join(part for part in values if clean_item(part))


def _collect_custom_sections(sections: dict[str, str]) -> dict[str, list[str]]:
    custom: dict[str, list[str]] = {}
    for key, value in sections.items():
        if not key.startswith("custom:"):
            continue
        title = key.split("custom:", 1)[1].strip().title()
        items = split_bullets(value)
        if items:
            custom[title] = items
    return custom


def _parse_personal_info(lines: list[str]) -> NormalizedPersonalInfo:
    combined = "\n".join(lines)
    emails = extract_emails(combined)
    phone = extract_phone(combined)
    urls = extract_urls(combined)
    linkedin = next((url for url in urls if LINKEDIN_RE.search(url)), None)
    github = next((url for url in urls if GITHUB_RE.search(url)), None)
    other_url = next((url for url in urls if url not in {linkedin, github}), None)
    name = None
    for line in lines[:4]:
        candidate = clean_item(line)
        if not candidate or any(token in candidate.lower() for token in ("@", "linkedin", "github", "www.")):
            continue
        if len(candidate.split()) <= 5:
            name = candidate
            break
    location = None
    inline_items = split_inline_items(combined)
    for item in inline_items:
        lower_item = item.lower()
        if item == name or item in emails or item == phone:
            continue
        if (name and name.lower() in lower_item) or any(email.lower() in lower_item for email in emails):
            continue
        if any(token in lower_item for token in ("linkedin", "github", "www.", "http")):
            continue
        if re.search(r"[a-z]", item, re.I):
            location = item
            break
    return NormalizedPersonalInfo(
        full_name=name,
        email=emails[0] if emails else None,
        phone=phone,
        location=location,
        linkedin=linkedin,
        portfolio=github,
        website=other_url,
    )


def _split_skill_line(line: str) -> list[str]:
    if "●" in line:
        return [clean_item(part) for part in line.split("●") if clean_item(part)]
    return split_inline_items(line) or [line]


def _parse_interests(text: str | None) -> list[str]:
    inline = [item for item in split_inline_items(text) if item.casefold() != "page 2"]
    if inline:
        return unique_preserve(inline)
    return unique_preserve(item for item in _parse_list_section(text) if item.casefold() != "page 2")


def _parse_list_section(text: str | None) -> list[str]:
    if not text:
        return []
    inline = split_inline_items(text)
    if len(inline) > 1:
        return unique_preserve(inline)
    lines = split_lines(text)
    if len(lines) > 1:
        return unique_preserve(lines)
    return split_bullets(text)


def _parse_skills_from_text(text: str, warnings: list[str]) -> NormalizedSkills:
    items = unique_preserve(
        item
        for line in split_bullets(text)
        for item in _split_skill_line(line)
    )
    known = extract_known_terms(text)
    soft_skills = [item for item in items if item.lower() in {skill.lower() for skill in _soft_skill_catalog()}]
    technical = [item for item in items if item not in soft_skills]
    if technical and not any(known.values()):
        warnings.append("Skills inferred from free text may require confirmation")
    return NormalizedSkills(
        technical_skills=unique_preserve(technical),
        soft_skills=unique_preserve(soft_skills),
        tools=known.get("tools", []),
        languages=known.get("languages", []),
        frameworks=known.get("frameworks", []),
        databases=known.get("databases", []),
        cloud=known.get("cloud", []),
        certifications=[item for item in items if item.lower() in {term.lower() for term in CERTIFICATION_TERMS}],
    )


def _parse_experience_section(text: str, warnings: list[str]) -> list[NormalizedWorkExperience]:
    entries = _split_entry_blocks(text)
    result: list[NormalizedWorkExperience] = []
    for idx, block in enumerate(entries, start=1):
        lines = split_lines(block)
        if not lines:
            continue
        start_date, end_date, is_current = detect_date_range(block)
        tech_lines = [line for line in lines if line.lower().startswith("tech:")]
        bullets = [bullet for bullet in split_bullets(block) if not bullet.lower().startswith("tech:")]
        header_line = lines[0]
        if bullets and clean_item(bullets[0]).casefold() == clean_item(header_line).casefold():
            bullets = bullets[1:]
        company, job_title = _split_role_company(header_line)
        if not company and len(lines) > 1:
            company, job_title = company or _company_from_line(lines[1]), job_title
        technologies = unique_preserve(_collect_known_terms(block) + [item for line in tech_lines for item in split_inline_items(line.replace("Tech:", "").replace("Tech", ""))])
        result.append(
            NormalizedWorkExperience(
                id=f"exp_{idx}",
                company=company,
                job_title=job_title,
                employment_type=_infer_employment_type(block),
                location=_extract_location(lines[1:3]),
                start_date=start_date,
                end_date=end_date,
                is_current=is_current,
                bullets=bullets,
                technologies=technologies,
                achievements=[bullet for bullet in bullets if re.search(r"\b\d", bullet)],
                raw_text=block.strip(),
            )
        )
    if not result and clean_item(text):
        warnings.append("Could not confidently parse work experience entries")
    return result


def _parse_projects_section(text: str, warnings: list[str]) -> list[NormalizedProject]:
    entries = _split_entry_blocks(text)
    result: list[NormalizedProject] = []
    for idx, block in enumerate(entries, start=1):
        lines = split_lines(block)
        if not lines:
            continue
        start_date, end_date, _ = detect_date_range(block)
        name = clean_item(lines[0])
        bullets = split_bullets(block)
        if bullets and clean_item(bullets[0]).casefold() == name.casefold():
            bullets = bullets[1:]
        description = next((line for line in lines[1:] if not detect_date_range(line)[0] and not _looks_like_heading(line)), None)
        urls = extract_urls(block)
        result.append(
            NormalizedProject(
                id=f"proj_{idx}",
                name=name,
                role=None,
                start_date=start_date,
                end_date=end_date,
                description=description,
                bullets=bullets,
                technologies=unique_preserve(_collect_known_terms(block)),
                link=urls[0] if urls else None,
            )
        )
    if not result and clean_item(text):
        warnings.append("Could not confidently parse project entries")
    return result


def _parse_education_section(text: str, warnings: list[str]) -> list[NormalizedEducation]:
    entries = _split_education_blocks(text)
    result: list[NormalizedEducation] = []
    for idx, block in enumerate(entries, start=1):
        lines = [_repair_broken_education_token(line) for line in split_lines(block)]
        if not lines:
            continue
        header_degree, header_field, header_institution, header_start, header_end, header_location = _parse_education_header_line(lines[0])
        institution_index = next((i for i, line in enumerate(lines) if _looks_like_institution(line)), None)
        institution = header_institution or (lines[institution_index] if institution_index is not None else None)
        pre_institution = lines[:institution_index] if institution_index is not None else lines[:2]
        degree_line, field = _extract_education_degree_and_field(pre_institution)
        date_line = next((line for line in lines if detect_date_range(line)[0]), None)
        start_date, end_date, _ = detect_date_range(date_line or block)
        grade = next((line for line in lines if re.search(r"\b(?:gpa|grade|distinction|first class|2:1|2:2)\b", line, re.I)), None)
        result.append(
            NormalizedEducation(
                id=f"edu_{idx}",
                institution=institution,
                degree=header_degree or degree_line,
                field_of_study=header_field or field,
                start_date=header_start or start_date,
                end_date=header_end or end_date,
                grade=grade,
                location=header_location or _extract_location(lines),
            )
        )
    if not result and clean_item(text):
        warnings.append("Could not confidently parse education entries")
    return result


def _split_education_blocks(text: str) -> list[str]:
    lines = [clean_item(line) for line in text.splitlines() if clean_item(line)]
    if not lines:
        return []
    blocks: list[list[str]] = []
    current: list[str] = []
    for index, line in enumerate(lines):
        current.append(line)
        next_line = lines[index + 1] if index + 1 < len(lines) else None
        if detect_date_range(line)[0] and next_line and not detect_date_range(next_line)[0]:
            blocks.append(current)
            current = []
    if current:
        blocks.append(current)
    return ["\n".join(block) for block in blocks]


def _repair_broken_education_token(line: str) -> str:
    return re.sub(r"\s+", " ", line).strip()


def _extract_education_degree_and_field(lines: list[str]) -> tuple[str | None, str | None]:
    if not lines:
        return None, None
    tokens = [clean_item(line).upper() for line in lines if clean_item(line)]
    degree = None
    remainder = tokens[:]

    if len(tokens) >= 2 and tokens[0] in {"MS", "BS", "BA", "MA"} and tokens[1] == "C":
        degree = f"{tokens[0]}C".replace("MSC", "MSc").replace("BSC", "BSc").replace("BAC", "BAc").replace("MAC", "MAc")
        remainder = tokens[2:]
    elif len(tokens) >= 2 and tokens[0] == "P" and tokens[1] == "HD":
        degree = "PhD"
        remainder = tokens[2:]
    elif tokens and any(term in tokens[0].lower() for term in DEGREE_HINTS):
        degree = lines[0]
        remainder = tokens[1:]

    repaired_words: list[str] = []
    index = 0
    while index < len(remainder):
        token = remainder[index]
        if len(token) == 1 and index + 1 < len(remainder):
            repaired_words.append((token + remainder[index + 1]).title())
            index += 2
            continue
        repaired_words.append(token.title())
        index += 1

    field = " ".join(repaired_words).strip() or None
    if degree == "Msc":
        degree = "MSc"
    elif degree == "Bsc":
        degree = "BSc"
    return degree, field


def _parse_education_header_line(line: str) -> tuple[str | None, str | None, str | None, str | None, str | None, str | None]:
    parts = [clean_item(part) for part in line.split("|") if clean_item(part)]
    if len(parts) < 3:
        return None, None, None, None, None, None
    degree_part = parts[0]
    date_part = next((part for part in parts if detect_date_range(part)[0]), None)
    institution_part = parts[-1] if parts[-1] != date_part else None
    start_date, end_date, _ = detect_date_range(date_part or "")

    degree = None
    field = None
    degree_match = re.match(r"(?i)^(msc|bsc|mba|ma|ba|bs|ms|phd)(?:\s+in)?\s+(.*)$", degree_part)
    if degree_match:
        degree_token = degree_match.group(1).upper()
        degree = {
            "MSC": "MSc",
            "BSC": "BSc",
            "MBA": "MBA",
            "MA": "MA",
            "BA": "BA",
            "BS": "BS",
            "MS": "MS",
            "PHD": "PhD",
        }.get(degree_token, degree_token.title())
        field = clean_item(degree_match.group(2)).title() or None

    location = None
    institution = institution_part
    if institution_part and "," in institution_part:
        pieces = [clean_item(part) for part in institution_part.split(",") if clean_item(part)]
        if pieces:
            institution = pieces[0]
            if len(pieces) > 1:
                location = ", ".join(pieces[1:])
    return degree, field, institution, start_date, end_date, location


def _parse_certifications_section(text: str, warnings: list[str]) -> list[NormalizedCertification]:
    entries = _split_entry_blocks(text)
    result: list[NormalizedCertification] = []
    for idx, block in enumerate(entries, start=1):
        lines = split_lines(block)
        if not lines:
            continue
        start_date, end_date, _ = detect_date_range(block)
        issuer = lines[1] if len(lines) > 1 else None
        credential = next((line for line in lines if "credential" in line.lower() or "license" in line.lower()), None)
        result.append(
            NormalizedCertification(
                id=f"cert_{idx}",
                name=lines[0],
                issuer=issuer,
                issue_date=start_date,
                expiry_date=end_date,
                credential_id=credential,
            )
        )
    if not result and clean_item(text):
        warnings.append("Could not confidently parse certification entries")
    return result


def _normalize_skills(source: Any, warnings: list[str], source_summary: str | None = None) -> NormalizedSkills:
    if isinstance(source, dict):
        technical = _as_list(source.get("skills") or source.get("technical_skills"))
        soft = _as_list(source.get("soft_skills"))
        tools = _as_list(source.get("tools"))
        languages = _as_list(source.get("languages"))
        frameworks = _as_list(source.get("frameworks"))
        databases = _as_list(source.get("databases"))
        cloud = _as_list(source.get("cloud"))
        certifications = _as_list(source.get("certifications"))
    elif isinstance(source, str):
        technical = split_inline_items(source)
        soft, tools, languages, frameworks, databases, cloud, certifications = [], [], [], [], [], [], []
    else:
        technical = _as_list(source)
        soft, tools, languages, frameworks, databases, cloud, certifications = [], [], [], [], [], [], []

    combined_text = "\n".join([source_summary or "", ", ".join(technical)])
    known = extract_known_terms(combined_text)
    if technical and not any((tools, languages, frameworks, databases, cloud)):
        warnings.append("Skills grouped into general technical_skills; category splits may require confirmation")
    return NormalizedSkills(
        technical_skills=unique_preserve(technical),
        soft_skills=unique_preserve(soft),
        tools=unique_preserve(tools + known.get("tools", [])),
        languages=unique_preserve(languages + known.get("languages", [])),
        frameworks=unique_preserve(frameworks + known.get("frameworks", [])),
        databases=unique_preserve(databases + known.get("databases", [])),
        cloud=unique_preserve(cloud + known.get("cloud", [])),
        certifications=unique_preserve(certifications),
    )


def _normalize_additional_sections(source: Any) -> AdditionalSections:
    source_dict = _as_dict(source)
    custom: dict[str, list[str]] = {}
    for key, value in source_dict.items():
        if key in {"awards", "publications", "volunteering", "interests"}:
            continue
        items = split_bullets(value if isinstance(value, str) else "\n".join(_as_list(value)))
        if items:
            custom[key] = items
    return AdditionalSections(
        awards=split_bullets(source_dict.get("awards")),
        publications=split_bullets(source_dict.get("publications")),
        volunteering=split_bullets(source_dict.get("volunteering")),
        interests=split_bullets(source_dict.get("interests")),
        custom_sections=custom,
    )


def _as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, tuple):
        return list(value)
    if isinstance(value, str):
        return [item for item in split_inline_items(value) if item]
    return [value]


def _first_value(data: dict[str, Any], *keys: str) -> str | None:
    for key in keys:
        value = data.get(key)
        if value is None:
            continue
        cleaned = clean_item(value)
        if cleaned:
            return cleaned
    return None


def _collect_known_terms(value: Any) -> list[str]:
    if isinstance(value, dict):
        text = "\n".join(str(item) for item in value.values() if item is not None)
    elif isinstance(value, list):
        text = "\n".join(str(item) for item in value)
    else:
        text = str(value or "")
    known = extract_known_terms(text)
    return unique_preserve(
        known.get("tools", [])
        + known.get("languages", [])
        + known.get("frameworks", [])
        + known.get("databases", [])
        + known.get("cloud", [])
    )


def _compose_raw_entry_text(entry: dict[str, Any], bullets: Iterable[str]) -> str:
    pieces = [str(value) for value in entry.values() if value not in (None, [], {})]
    pieces.extend(bullets)
    return "\n".join(unique_preserve(pieces))


def _extract_dates_from_dict(entry: dict[str, Any]) -> tuple[str | None, str | None, bool]:
    start = _first_value(entry, "start_date", "start")
    end = _first_value(entry, "end_date", "end")
    is_current = bool(entry.get("is_current"))
    if start or end:
        return start, end, is_current
    return detect_date_range(_compose_raw_entry_text(entry, []))


def _split_entry_blocks(text: str) -> list[str]:
    normalized = text.strip()
    if not normalized:
        return []
    blocks = [block.strip() for block in re.split(r"\n\s*\n", normalized) if clean_item(block)]
    if len(blocks) > 1:
        return blocks
    lines = normalized.splitlines()
    blocks = []
    current: list[str] = []
    for line in lines:
        stripped = clean_item(line)
        if not stripped:
            continue
        new_entry = bool(current) and not stripped.startswith(("-", "•")) and (
            detect_date_range(stripped)[0]
            or "|" in stripped
            or " at " in stripped.lower()
            or _looks_like_role_header(stripped)
        )
        if new_entry:
            blocks.append("\n".join(current))
            current = [line]
        else:
            current.append(line)
    if current:
        blocks.append("\n".join(current))
    return blocks


def _split_role_company(header_line: str) -> tuple[str | None, str | None]:
    if "|" in header_line:
        parts = [clean_item(part) for part in header_line.split("|") if clean_item(part)]
        if len(parts) >= 2:
            date_index = next((idx for idx, part in enumerate(parts) if detect_date_range(part)[0]), None)
            middle = parts[1:date_index] if date_index is not None else parts[1:]
            company = middle[-1] if middle else parts[1]
            return company, parts[0]
    if " at " in header_line.lower():
        role, company = re.split(r"(?i)\s+at\s+", header_line, maxsplit=1)
        return clean_item(company), clean_item(role)
    if " - " in header_line:
        parts = [clean_item(part) for part in header_line.split(" - ") if clean_item(part)]
        if len(parts) >= 2:
            return parts[1], parts[0]
    if "," in header_line:
        parts = [clean_item(part) for part in header_line.split(",") if clean_item(part)]
        if len(parts) == 2 and _looks_like_company(parts[1]):
            return parts[1], parts[0]
    return None, clean_item(header_line)


def _company_from_line(value: str) -> str | None:
    candidate = clean_item(value)
    if _looks_like_institution(candidate):
        return None
    return candidate if _looks_like_company(candidate) else None


def _infer_employment_type(text: str) -> str | None:
    lowered = text.lower()
    for value in ("full-time", "part-time", "contract", "internship", "freelance", "temporary"):
        if value in lowered:
            return value
    return None


def _extract_location(lines: list[str]) -> str | None:
    for line in lines:
        candidate = clean_item(line)
        if not candidate:
            continue
        if any(token in candidate.lower() for token in ("remote", "hybrid", "onsite")):
            return candidate
        if "," in candidate and len(candidate.split()) <= 6:
            return candidate
    return None


def _looks_like_institution(value: str) -> bool:
    lowered = clean_item(value).lower()
    return any(token in lowered for token in ("university", "college", "school", "academy", "institute", "polytechnic"))


def _looks_like_company(value: str) -> bool:
    candidate = clean_item(value)
    if not candidate or len(candidate.split()) > 8:
        return False
    lowered = candidate.lower()
    if _looks_like_institution(candidate):
        return False
    return bool(
        re.search(r"\b(ltd|llc|inc|corp|company|technologies|solutions|group|studio|agency|hotel|restaurant|bank|clinic)\b", lowered)
        or candidate.isupper()
        or sum(1 for word in candidate.split() if word[:1].isupper()) >= 1
    )


def _looks_like_role_header(value: str) -> bool:
    candidate = clean_item(value)
    if not candidate or candidate.startswith(("-", "•")):
        return False
    if detect_date_range(candidate)[0]:
        return True
    if "|" in candidate or " at " in candidate.lower():
        return True
    lowered = candidate.lower()
    role_terms = (
        "engineer",
        "developer",
        "manager",
        "analyst",
        "consultant",
        "assistant",
        "associate",
        "specialist",
        "intern",
        "coordinator",
        "executive",
        "officer",
        "designer",
        "administrator",
        "teacher",
        "nurse",
        "waiter",
        "concierge",
        "chef",
        "server",
    )
    return any(term in lowered for term in role_terms) and len(candidate.split()) <= 10


def _soft_skill_catalog() -> set[str]:
    from app.services.cv_analysis_common import SOFT_SKILLS

    return set(SOFT_SKILLS)


def _merge_normalized_cvs(primary: NormalizedCV, fallback: NormalizedCV) -> NormalizedCV:
    personal_info = NormalizedPersonalInfo(
        full_name=primary.personal_info.full_name or fallback.personal_info.full_name,
        email=primary.personal_info.email or fallback.personal_info.email,
        phone=primary.personal_info.phone or fallback.personal_info.phone,
        location=primary.personal_info.location or fallback.personal_info.location,
        linkedin=primary.personal_info.linkedin or fallback.personal_info.linkedin,
        portfolio=primary.personal_info.portfolio or fallback.personal_info.portfolio,
        website=primary.personal_info.website or fallback.personal_info.website,
    )
    skills = NormalizedSkills(
        technical_skills=unique_preserve(primary.skills.technical_skills + fallback.skills.technical_skills),
        soft_skills=unique_preserve(primary.skills.soft_skills + fallback.skills.soft_skills),
        tools=unique_preserve(primary.skills.tools + fallback.skills.tools),
        languages=unique_preserve(primary.skills.languages + fallback.skills.languages),
        frameworks=unique_preserve(primary.skills.frameworks + fallback.skills.frameworks),
        databases=unique_preserve(primary.skills.databases + fallback.skills.databases),
        cloud=unique_preserve(primary.skills.cloud + fallback.skills.cloud),
        certifications=unique_preserve(primary.skills.certifications + fallback.skills.certifications),
    )
    additional_sections = AdditionalSections(
        awards=unique_preserve(primary.additional_sections.awards + fallback.additional_sections.awards),
        publications=unique_preserve(primary.additional_sections.publications + fallback.additional_sections.publications),
        volunteering=unique_preserve(primary.additional_sections.volunteering + fallback.additional_sections.volunteering),
        interests=unique_preserve(primary.additional_sections.interests + fallback.additional_sections.interests),
        custom_sections={
            **fallback.additional_sections.custom_sections,
            **primary.additional_sections.custom_sections,
        },
    )
    return NormalizedCV(
        personal_info=personal_info,
        professional_summary=primary.professional_summary or fallback.professional_summary,
        skills=skills,
        work_experience=primary.work_experience or fallback.work_experience,
        projects=primary.projects or fallback.projects,
        education=primary.education or fallback.education,
        certifications=primary.certifications or fallback.certifications,
        additional_sections=additional_sections,
        parser_warnings=unique_preserve(primary.parser_warnings + fallback.parser_warnings),
        parser_source=primary.parser_source or fallback.parser_source,
        parser_confidence_score=max(primary.parser_confidence_score, fallback.parser_confidence_score),
        parser_section_confidence=primary.parser_section_confidence or fallback.parser_section_confidence,
        low_confidence_sections=unique_preserve(primary.low_confidence_sections + fallback.low_confidence_sections),
        review_recommendations=unique_preserve(primary.review_recommendations + fallback.review_recommendations),
    )


def _compute_parser_confidence(normalized: NormalizedCV) -> tuple[int, dict[str, int], list[str], list[str]]:
    personal_score = 20
    if normalized.personal_info.full_name:
        personal_score += 35
    if normalized.personal_info.email:
        personal_score += 25
    if normalized.personal_info.phone or normalized.personal_info.location:
        personal_score += 10
    if normalized.personal_info.linkedin or normalized.personal_info.website or normalized.personal_info.portfolio:
        personal_score += 10
    personal_score = min(100, personal_score)

    summary_score = 20
    if normalized.professional_summary:
        summary_score += 55
        if len(normalized.professional_summary.split()) >= 12:
            summary_score += 15
        if len(normalized.professional_summary.split()) >= 25:
            summary_score += 10
    summary_score = min(100, summary_score)

    skill_items = (
        len(normalized.skills.technical_skills)
        + len(normalized.skills.tools)
        + len(normalized.skills.frameworks)
        + len(normalized.skills.databases)
        + len(normalized.skills.cloud)
        + len(normalized.skills.soft_skills)
        + len(normalized.skills.languages)
    )
    skills_score = min(100, 20 + skill_items * 8)

    experience_score = 15
    if normalized.work_experience:
        experience_score += min(35, len(normalized.work_experience) * 12)
        dated = sum(1 for item in normalized.work_experience if item.start_date)
        titled = sum(1 for item in normalized.work_experience if item.job_title or item.company)
        bullets = sum(1 for item in normalized.work_experience if item.bullets)
        experience_score += min(20, dated * 4)
        experience_score += min(15, titled * 3)
        experience_score += min(15, bullets * 3)
    experience_score = min(100, experience_score)

    projects_score = 25 if normalized.projects else 0
    if normalized.projects:
        projects_score += min(35, len(normalized.projects) * 12)
        projects_score += min(20, sum(1 for item in normalized.projects if item.description or item.bullets) * 6)
    projects_score = min(100, projects_score)

    education_score = 15
    if normalized.education:
        education_score += min(40, len(normalized.education) * 20)
        education_score += min(20, sum(1 for item in normalized.education if item.degree or item.field_of_study) * 6)
        education_score += min(15, sum(1 for item in normalized.education if item.institution) * 6)
    education_score = min(100, education_score)

    certifications_score = 20 if normalized.certifications else 0
    if normalized.certifications:
        certifications_score += min(40, len(normalized.certifications) * 18)
    certifications_score = min(100, certifications_score)

    section_scores = {
        "personal_info": personal_score,
        "professional_summary": summary_score,
        "skills": skills_score,
        "work_experience": experience_score,
        "projects": projects_score,
        "education": education_score,
        "certifications": certifications_score,
    }
    overall = round(sum(section_scores.values()) / len(section_scores))
    low_confidence_sections = [key for key, value in section_scores.items() if value < 60]
    recommendations: list[str] = []
    if "personal_info" in low_confidence_sections:
        recommendations.append("Review personal details because key contact fields were not parsed confidently.")
    if "professional_summary" in low_confidence_sections:
        recommendations.append("Review the summary because the parser could not confidently isolate a strong profile section.")
    if "work_experience" in low_confidence_sections:
        recommendations.append("Review work experience dates, titles, and bullets because role boundaries may be ambiguous.")
    if "projects" in low_confidence_sections and normalized.projects:
        recommendations.append("Review projects because project entries may be mixed with experience content.")
    if "education" in low_confidence_sections:
        recommendations.append("Review education because degree, institution, or date extraction may be incomplete.")
    if "skills" in low_confidence_sections:
        recommendations.append("Review skills because some items may be grouped or categorized incorrectly.")
    if not recommendations:
        recommendations.append("Parser confidence is acceptable, but you should still verify critical details before using the CV.")
    return overall, section_scores, low_confidence_sections, unique_preserve(recommendations)
