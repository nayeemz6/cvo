from __future__ import annotations

import math
import re
from datetime import datetime, timezone
from typing import Iterable

from app.schemas.cv_analysis_schema import (
    AnalysisMetadata,
    AnalyzeJobFitOptions,
    AnalyzeJobFitResponse,
    ConfidenceLabel,
    EvidenceRef,
    JobAnalysis,
    MatchReport,
    NormalizedCV,
    RequirementEvidence,
    RequirementMatchStatus,
    SectionScores,
    SectionSuggestion,
    SuggestionPriority,
    SuggestionSafeModeLabel,
    SuggestionType,
)
from app.services.cv_analysis_common import ACTION_VERBS, contains_metric, infer_role_terms, unique_preserve

# Heuristic weights are intentionally simple and transparent:
# - keyword overlap has the highest influence because ATS-style screening starts there
# - work evidence is next because direct role evidence matters more than education
# - projects matter, but lower than formal work evidence
# - summary alignment is useful but should not outweigh hard evidence
# - missing core requirements apply a visible penalty rather than hidden model logic
OVERALL_WEIGHTS = {
    "keyword_match": 0.35,
    "work_experience": 0.30,
    "projects": 0.10,
    "summary": 0.10,
    "content_strength": 0.15,
}


def analyze_job_fit(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
    options: AnalyzeJobFitOptions,
) -> AnalyzeJobFitResponse:
    matched, partial, missing = _compare_requirements(normalized_cv, job_analysis)
    section_scores = _build_section_scores(normalized_cv, job_analysis, matched, partial)
    keyword_match_score = _keyword_match_score(job_analysis, matched, partial, missing)
    content_strength_score = _content_strength_score(normalized_cv)
    ats_score = _ats_score_estimate(normalized_cv, job_analysis, keyword_match_score, matched, partial, missing)
    overall_score = _overall_match_score(
        keyword_match_score=keyword_match_score,
        work_score=section_scores.work_experience,
        project_score=section_scores.projects,
        summary_score=section_scores.summary,
        content_strength_score=content_strength_score,
        missing_core_count=len([item for item in missing if item.source_confidence == ConfidenceLabel.explicit]),
    )

    strong_evidence = [item for item in matched if _is_strong_evidence(item)]
    weak_evidence = [item for item in partial if item.evidence_refs or item.notes]
    keyword_gaps = unique_preserve([item.requirement for item in missing if item.requirement]) if options.include_keyword_gaps else []
    recruiter_concerns = _build_recruiter_concerns(normalized_cv, job_analysis, missing, partial)
    formatting_flags = _build_formatting_flags(normalized_cv)
    high_priority_fixes = _build_high_priority_fixes(missing, partial, recruiter_concerns)
    quick_wins = _build_quick_wins(normalized_cv, job_analysis, partial, missing)

    match_report = MatchReport(
        overall_match_score=overall_score if options.include_scores else 0,
        ATS_score_estimate=ats_score if options.include_scores else 0,
        keyword_match_score=keyword_match_score if options.include_scores else 0,
        content_strength_score=content_strength_score if options.include_scores else 0,
        section_scores=section_scores if options.include_scores else SectionScores(),
        matched_requirements=matched,
        partially_matched_requirements=partial,
        missing_requirements=missing,
        strong_evidence=strong_evidence,
        weak_evidence=weak_evidence,
        keyword_gaps=keyword_gaps,
        recruiter_concerns=recruiter_concerns,
        formatting_or_ats_flags=formatting_flags,
        high_priority_fixes=high_priority_fixes,
        quick_wins=quick_wins,
    )

    suggestions = generate_section_suggestions(normalized_cv, job_analysis, match_report) if options.include_suggestions else []
    warnings = unique_preserve(normalized_cv.parser_warnings + job_analysis.extraction_warnings)

    return AnalyzeJobFitResponse(
        normalized_cv=normalized_cv,
        job_analysis=job_analysis,
        match_report=match_report,
        section_suggestions=suggestions,
        metadata=AnalysisMetadata(
            generated_at=datetime.now(timezone.utc),
            warnings=warnings,
        ),
    )


def _compare_requirements(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
) -> tuple[list[RequirementEvidence], list[RequirementEvidence], list[RequirementEvidence]]:
    requirements = []
    for bucket_name in (
        "required_skills",
        "preferred_skills",
        "required_tools",
        "required_frameworks",
        "required_languages",
        "required_cloud",
        "required_databases",
        "soft_skills",
        "certifications",
        "education_requirements",
        "experience_requirements",
    ):
        requirements.extend(getattr(job_analysis, bucket_name))
    requirements = _dedupe_requirement_items(requirements)

    matched: list[RequirementEvidence] = []
    partial: list[RequirementEvidence] = []
    missing: list[RequirementEvidence] = []
    for item in requirements:
        evidence_refs, notes, strength = _find_evidence(normalized_cv, item.value)
        evidence = RequirementEvidence(
            requirement=item.value,
            status=RequirementMatchStatus.matched if strength == "matched" else RequirementMatchStatus.partial if strength == "partial" else RequirementMatchStatus.missing,
            source_confidence=item.source_confidence,
            evidence_refs=evidence_refs,
            notes=notes,
        )
        if strength == "matched":
            matched.append(evidence)
        elif strength == "partial":
            partial.append(evidence)
        else:
            missing.append(evidence)
    return matched, partial, missing


def _dedupe_requirement_items(items):
    priority = {
        ConfidenceLabel.explicit: 3,
        ConfidenceLabel.likely: 2,
        ConfidenceLabel.inferred: 1,
    }
    deduped = {}
    ordered_keys: list[str] = []
    for item in items:
        value = (getattr(item, "value", "") or "").strip()
        if not value:
            continue
        key = re.sub(r"\s+", " ", value).casefold()
        existing = deduped.get(key)
        if existing is None:
            deduped[key] = item
            ordered_keys.append(key)
            continue
        if priority.get(item.source_confidence, 0) > priority.get(existing.source_confidence, 0):
            deduped[key] = item
    return [deduped[key] for key in ordered_keys]


def _find_evidence(normalized_cv: NormalizedCV, requirement: str) -> tuple[list[EvidenceRef], str | None, str]:
    term = requirement.casefold()
    refs: list[EvidenceRef] = []
    notes: str | None = None

    if term in (normalized_cv.professional_summary or "").casefold():
        refs.append(EvidenceRef(section="professional_summary"))

    skill_hits = _skill_matches(normalized_cv, term)
    if skill_hits:
        refs.extend(skill_hits)

    for item in normalized_cv.work_experience:
        if term in " ".join([item.job_title or "", item.company or "", item.raw_text or ""]).casefold():
            refs.append(EvidenceRef(section="work_experience", item_id=item.id))
        for index, bullet in enumerate(item.bullets):
            if term in bullet.casefold():
                refs.append(EvidenceRef(section="work_experience", item_id=item.id, bullet_index=index))

    for item in normalized_cv.projects:
        if term in " ".join([item.name or "", item.description or ""]).casefold():
            refs.append(EvidenceRef(section="projects", item_id=item.id))
        for index, bullet in enumerate(item.bullets):
            if term in bullet.casefold():
                refs.append(EvidenceRef(section="projects", item_id=item.id, bullet_index=index))

    for item in normalized_cv.education:
        if term in " ".join([item.degree or "", item.field_of_study or "", item.institution or ""]).casefold():
            refs.append(EvidenceRef(section="education", item_id=item.id))

    for item in normalized_cv.certifications:
        if term in " ".join([item.name or "", item.issuer or ""]).casefold():
            refs.append(EvidenceRef(section="certifications", item_id=item.id))

    if refs:
        strength = "matched" if any(ref.section in {"work_experience", "projects"} and ref.bullet_index is not None for ref in refs) else "partial"
        if strength == "partial":
            notes = "Evidence exists but is indirect or not anchored in strong bullet-level experience"
        return refs, notes, strength

    tokens = _significant_tokens(requirement)
    partial_refs = []
    if len(tokens) > 1:
        combined = _combined_cv_text(normalized_cv).casefold()
        overlap = [token for token in tokens if token in combined]
        if overlap:
            partial_refs.append(EvidenceRef(section="skills"))
            notes = f"Partial overlap found for keywords: {', '.join(overlap[:3])}"
            return partial_refs, notes, "partial"
    return [], None, "missing"


def _skill_matches(normalized_cv: NormalizedCV, term: str) -> list[EvidenceRef]:
    buckets = [
        normalized_cv.skills.technical_skills,
        normalized_cv.skills.soft_skills,
        normalized_cv.skills.tools,
        normalized_cv.skills.languages,
        normalized_cv.skills.frameworks,
        normalized_cv.skills.databases,
        normalized_cv.skills.cloud,
        normalized_cv.skills.certifications,
    ]
    for bucket in buckets:
        if any(term == item.casefold() or term in item.casefold() for item in bucket):
            return [EvidenceRef(section="skills")]
    return []


def _combined_cv_text(normalized_cv: NormalizedCV) -> str:
    parts = [
        normalized_cv.professional_summary or "",
        " ".join(normalized_cv.skills.technical_skills),
        " ".join(normalized_cv.skills.soft_skills),
        " ".join(normalized_cv.skills.tools),
        " ".join(normalized_cv.skills.languages),
        " ".join(normalized_cv.skills.frameworks),
        " ".join(normalized_cv.skills.databases),
        " ".join(normalized_cv.skills.cloud),
        " ".join(normalized_cv.skills.certifications),
    ]
    for item in normalized_cv.work_experience:
        parts.append(" ".join([item.job_title or "", item.company or "", item.raw_text or "", *item.bullets]))
    for item in normalized_cv.projects:
        parts.append(" ".join([item.name or "", item.description or "", *item.bullets]))
    for item in normalized_cv.education:
        parts.append(" ".join([item.degree or "", item.field_of_study or "", item.institution or ""]))
    for item in normalized_cv.certifications:
        parts.append(" ".join([item.name or "", item.issuer or ""]))
    return " ".join(parts)


def _build_section_scores(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
    matched: list[RequirementEvidence],
    partial: list[RequirementEvidence],
) -> SectionScores:
    summary_score = 25 if normalized_cv.professional_summary else 0
    role_terms = infer_role_terms(job_analysis.target_role_title or "")
    if normalized_cv.professional_summary and any(term.casefold() in normalized_cv.professional_summary.casefold() for term in role_terms):
        summary_score += 40
    if normalized_cv.professional_summary and len(normalized_cv.professional_summary.split()) >= 25:
        summary_score += 20
    summary_score = min(summary_score, 100)

    skills_total = sum(
        len(bucket)
        for bucket in (
            normalized_cv.skills.technical_skills,
            normalized_cv.skills.tools,
            normalized_cv.skills.languages,
            normalized_cv.skills.frameworks,
            normalized_cv.skills.databases,
            normalized_cv.skills.cloud,
        )
    )
    skills_matches = len([item for item in matched + partial if item.evidence_refs and any(ref.section == "skills" for ref in item.evidence_refs)])
    skills_score = min(100, skills_total * 4 + skills_matches * 6)

    experience_bullets = sum(len(item.bullets) for item in normalized_cv.work_experience)
    experience_matches = len([item for item in matched if any(ref.section == "work_experience" for ref in item.evidence_refs)])
    work_score = min(100, len(normalized_cv.work_experience) * 18 + experience_bullets * 4 + experience_matches * 6)

    project_matches = len([item for item in matched if any(ref.section == "projects" for ref in item.evidence_refs)])
    projects_score = min(100, len(normalized_cv.projects) * 16 + project_matches * 10)

    education_matches = len([item for item in matched + partial if any(ref.section == "education" for ref in item.evidence_refs)])
    education_score = min(100, len(normalized_cv.education) * 25 + education_matches * 10)

    certification_matches = len([item for item in matched + partial if any(ref.section == "certifications" for ref in item.evidence_refs)])
    certification_score = min(100, len(normalized_cv.certifications) * 25 + certification_matches * 12)

    return SectionScores(
        summary=summary_score,
        skills=skills_score,
        work_experience=work_score,
        projects=projects_score,
        education=education_score,
        certifications=certification_score,
    )


def _keyword_match_score(
    job_analysis: JobAnalysis,
    matched: list[RequirementEvidence],
    partial: list[RequirementEvidence],
    missing: list[RequirementEvidence],
) -> int:
    total = max(len(matched) + len(partial) + len(missing), 1)
    explicit_missing_penalty = len([item for item in missing if item.source_confidence == ConfidenceLabel.explicit]) * 4
    score = ((len(matched) * 1.0) + (len(partial) * 0.5)) / total * 100
    score -= explicit_missing_penalty
    if job_analysis.required_skills and not matched:
        score -= 10
    return max(0, min(100, round(score)))


def _content_strength_score(normalized_cv: NormalizedCV) -> int:
    bullet_count = sum(len(item.bullets) for item in normalized_cv.work_experience)
    action_count = 0
    metric_count = 0
    for item in normalized_cv.work_experience:
        for bullet in item.bullets:
            lowered = bullet.casefold()
            if any(re.search(rf"(?<!\w){re.escape(verb)}(?!\w)", lowered) for verb in ACTION_VERBS):
                action_count += 1
            if contains_metric(bullet):
                metric_count += 1
    score = 20
    if normalized_cv.professional_summary:
        score += 15
    score += min(25, bullet_count * 3)
    score += min(20, action_count * 3)
    score += min(20, metric_count * 5)
    if any(item.technologies for item in normalized_cv.work_experience) or normalized_cv.skills.technical_skills:
        score += 10
    return max(0, min(100, round(score)))


def _ats_score_estimate(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
    keyword_match_score: int,
    matched: list[RequirementEvidence],
    partial: list[RequirementEvidence],
    missing: list[RequirementEvidence],
) -> int:
    score = 10
    if normalized_cv.personal_info.full_name and normalized_cv.personal_info.email:
        score += 8
    if normalized_cv.professional_summary:
        score += 6
    if normalized_cv.skills.technical_skills or normalized_cv.skills.tools:
        score += 8
    if normalized_cv.work_experience:
        score += 12
        if all(item.start_date for item in normalized_cv.work_experience):
            score += 4
    if normalized_cv.education:
        score += 6
    if sum(len(item.bullets) for item in normalized_cv.work_experience) >= 4:
        score += 4
    score += round(keyword_match_score * 0.35)

    explicit_missing = len([item for item in missing if item.source_confidence == ConfidenceLabel.explicit])
    total_missing = len(missing)
    partial_count = len(partial)
    score -= min(35, explicit_missing * 8)
    score -= min(20, max(0, total_missing - explicit_missing) * 2)
    score -= min(12, partial_count)

    if job_analysis.target_role_title and normalized_cv.work_experience:
        target_role = job_analysis.target_role_title.casefold()
        title_text = " ".join(item.job_title or "" for item in normalized_cv.work_experience).casefold()
        if target_role not in title_text:
            score -= 12

    if not matched and (job_analysis.required_skills or job_analysis.required_frameworks or job_analysis.required_languages):
        score -= 15
    return max(0, min(100, score))


def _overall_match_score(
    *,
    keyword_match_score: int,
    work_score: int,
    project_score: int,
    summary_score: int,
    content_strength_score: int,
    missing_core_count: int,
) -> int:
    score = (
        keyword_match_score * OVERALL_WEIGHTS["keyword_match"]
        + work_score * OVERALL_WEIGHTS["work_experience"]
        + project_score * OVERALL_WEIGHTS["projects"]
        + summary_score * OVERALL_WEIGHTS["summary"]
        + content_strength_score * OVERALL_WEIGHTS["content_strength"]
    )
    score -= min(20, missing_core_count * 5)
    return max(0, min(100, round(score)))


def _build_recruiter_concerns(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
    missing: list[RequirementEvidence],
    partial: list[RequirementEvidence],
) -> list[str]:
    concerns = []
    if not normalized_cv.professional_summary:
        concerns.append("Professional summary is missing, which weakens role alignment for recruiters")
    if sum(len(item.achievements) for item in normalized_cv.work_experience) == 0:
        concerns.append("Work experience bullets lack quantified outcomes")
    if any(item.source_confidence == ConfidenceLabel.explicit for item in missing):
        concerns.append("CV does not demonstrate one or more explicitly required job requirements")
    if job_analysis.target_role_title and normalized_cv.work_experience:
        title_text = " ".join(item.job_title or "" for item in normalized_cv.work_experience).casefold()
        if job_analysis.target_role_title.casefold() not in title_text:
            concerns.append("Current job titles do not clearly align with the target role language")
    if partial:
        concerns.append("Several important requirements are only supported indirectly and may need clearer evidence")
    return unique_preserve(concerns)


def _build_formatting_flags(normalized_cv: NormalizedCV) -> list[str]:
    flags = []
    if not normalized_cv.professional_summary:
        flags.append("Missing professional summary")
    if any(not item.start_date for item in normalized_cv.work_experience):
        flags.append("One or more work experience entries are missing dates")
    if any(not item.bullets for item in normalized_cv.work_experience):
        flags.append("One or more work experience entries are missing bullet points")
    if not normalized_cv.skills.technical_skills and not normalized_cv.skills.tools:
        flags.append("Skills section is thin for ATS parsing")
    return unique_preserve(flags)


def _build_high_priority_fixes(
    missing: list[RequirementEvidence],
    partial: list[RequirementEvidence],
    recruiter_concerns: list[str],
) -> list[str]:
    fixes = []
    for item in missing[:5]:
        if item.source_confidence == ConfidenceLabel.explicit:
            fixes.append(f"Address missing core requirement: {item.requirement}")
    for item in partial[:3]:
        fixes.append(f"Strengthen evidence for: {item.requirement}")
    fixes.extend(recruiter_concerns[:3])
    return unique_preserve(fixes)[:8]


def _build_quick_wins(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
    partial: list[RequirementEvidence],
    missing: list[RequirementEvidence],
) -> list[str]:
    wins = []
    if normalized_cv.professional_summary and job_analysis.target_role_title and job_analysis.target_role_title.casefold() not in normalized_cv.professional_summary.casefold():
        wins.append(f"Reference the target role '{job_analysis.target_role_title}' in the summary if accurate")
    if sum(len(item.achievements) for item in normalized_cv.work_experience) < 2:
        wins.append("Add measurable outcomes to the strongest work experience bullets")
    for item in partial[:2]:
        wins.append(f"Surface clearer evidence for {item.requirement}")
    for item in missing[:2]:
        if item.source_confidence != ConfidenceLabel.explicit:
            wins.append(f"Consider adding relevant keyword coverage for {item.requirement} if already supported elsewhere in the CV")
    return unique_preserve(wins)[:8]


def _is_strong_evidence(item: RequirementEvidence) -> bool:
    return any(ref.section in {"work_experience", "projects"} and ref.bullet_index is not None for ref in item.evidence_refs)


def _significant_tokens(value: str) -> list[str]:
    return [token for token in re.findall(r"[A-Za-z0-9+#.]+", value.casefold()) if len(token) > 2]


def generate_section_suggestions(
    normalized_cv: NormalizedCV,
    job_analysis: JobAnalysis,
    match_report: MatchReport,
) -> list[SectionSuggestion]:
    suggestions: list[SectionSuggestion] = []

    if not normalized_cv.professional_summary:
        suggestions.append(
            SectionSuggestion(
                suggestion_id="summary_add_alignment",
                section="professional_summary",
                suggestion_type=SuggestionType.rewrite_summary,
                priority=SuggestionPriority.high,
                title="Add a role-aligned professional summary",
                reason="The CV has no summary to frame the candidate against the target role",
                current_content=None,
                suggested_change=_summary_suggestion_text(normalized_cv, job_analysis),
                safe_mode_label=SuggestionSafeModeLabel.reorganize_existing_content,
                related_job_requirements=[job_analysis.target_role_title or "target role"],
                evidence_refs=[],
                editable=True,
            )
        )
    elif any(item.requirement.casefold() not in normalized_cv.professional_summary.casefold() for item in match_report.partially_matched_requirements[:2]):
        top_terms = [item.requirement for item in match_report.partially_matched_requirements[:2]]
        suggestions.append(
            SectionSuggestion(
                suggestion_id="summary_realign_keywords",
                section="professional_summary",
                suggestion_type=SuggestionType.rewrite_summary,
                priority=SuggestionPriority.medium,
                title="Align the summary to the job language",
                reason="The summary exists but does not surface enough of the target role keywords",
                current_content=normalized_cv.professional_summary,
                suggested_change=_summary_suggestion_text(normalized_cv, job_analysis),
                safe_mode_label=SuggestionSafeModeLabel.rewrite_existing_evidence,
                related_job_requirements=top_terms,
                evidence_refs=[EvidenceRef(section="professional_summary")],
                editable=True,
            )
        )

    missing_skill_terms = [item.requirement for item in match_report.missing_requirements if item.requirement and item.source_confidence != ConfidenceLabel.explicit][:3]
    if missing_skill_terms:
        suggestions.append(
            SectionSuggestion(
                suggestion_id="skills_grouping_gap",
                section="skills",
                suggestion_type=SuggestionType.improve_skills_grouping,
                priority=SuggestionPriority.medium,
                title="Review missing or buried keywords in skills",
                reason="Some job keywords are not clearly surfaced in the skills section",
                current_content=", ".join(unique_preserve(normalized_cv.skills.technical_skills + normalized_cv.skills.tools + normalized_cv.skills.frameworks)),
                suggested_change=f"Add only supported skills to the skills section and group them clearly. Review: {', '.join(missing_skill_terms)}.",
                safe_mode_label=SuggestionSafeModeLabel.verify_before_adding,
                related_job_requirements=missing_skill_terms,
                evidence_refs=[EvidenceRef(section="skills")],
                editable=True,
            )
        )

    for item in normalized_cv.work_experience:
        for index, bullet in enumerate(item.bullets[:3]):
            if not contains_metric(bullet):
                suggestions.append(
                    SectionSuggestion(
                        suggestion_id=f"{item.id}_metric_{index}",
                        section="work_experience",
                        target_item_id=item.id,
                        suggestion_type=SuggestionType.add_metrics_prompt,
                        priority=SuggestionPriority.medium,
                        title="Add a measurable outcome to this bullet",
                        reason="The bullet describes work performed but not its impact",
                        current_content=bullet,
                        suggested_change="Consider adding a measurable result such as volume handled, time saved, accuracy improved, revenue impact, or customer outcome if that evidence exists.",
                        safe_mode_label=SuggestionSafeModeLabel.verify_before_adding,
                        related_job_requirements=[],
                        evidence_refs=[EvidenceRef(section="work_experience", item_id=item.id, bullet_index=index)],
                        editable=True,
                    )
                )
                break
        related_partial = next((req for req in match_report.partially_matched_requirements if any(ref.item_id == item.id for ref in req.evidence_refs)), None)
        if related_partial and item.bullets:
            suggestions.append(
                SectionSuggestion(
                    suggestion_id=f"{item.id}_strengthen_alignment",
                    section="work_experience",
                    target_item_id=item.id,
                    suggestion_type=SuggestionType.strengthen_bullet,
                    priority=SuggestionPriority.high,
                    title=f"Strengthen bullet for {related_partial.requirement}",
                    reason="The role has some relevant evidence, but it is too indirect for the target job",
                    current_content=item.bullets[0],
                    suggested_change=_strengthen_bullet_text(item.bullets[0], related_partial.requirement),
                    safe_mode_label=SuggestionSafeModeLabel.rewrite_existing_evidence,
                    related_job_requirements=[related_partial.requirement],
                    evidence_refs=[EvidenceRef(section="work_experience", item_id=item.id, bullet_index=0)],
                    editable=True,
                )
            )

    for item in normalized_cv.projects[:2]:
        missing_project_term = next((req for req in match_report.partially_matched_requirements if req.requirement and not any(ref.item_id == item.id for ref in req.evidence_refs)), None)
        if missing_project_term:
            suggestions.append(
                SectionSuggestion(
                    suggestion_id=f"{item.id}_project_highlight",
                    section="projects",
                    target_item_id=item.id,
                    suggestion_type=SuggestionType.highlight_relevant_project,
                    priority=SuggestionPriority.medium,
                    title="Highlight the most relevant project evidence",
                    reason="Projects exist but the connection to the job requirements is not obvious",
                    current_content=item.description or " ".join(item.bullets),
                    suggested_change=f"Pull {missing_project_term.requirement} closer to the start of the project description if the project truly demonstrates it.",
                    safe_mode_label=SuggestionSafeModeLabel.reorganize_existing_content,
                    related_job_requirements=[missing_project_term.requirement],
                    evidence_refs=[EvidenceRef(section="projects", item_id=item.id)],
                    editable=True,
                )
            )

    if normalized_cv.education and any(job_analysis.education_requirements):
        edu = normalized_cv.education[0]
        suggestions.append(
            SectionSuggestion(
                suggestion_id=f"{edu.id}_education_clarity",
                section="education",
                target_item_id=edu.id,
                suggestion_type=SuggestionType.clarify_scope,
                priority=SuggestionPriority.low,
                title="Make education relevance easier to scan",
                reason="The job references education requirements and recruiters will scan this section quickly",
                current_content=" | ".join(filter(None, [edu.degree, edu.field_of_study, edu.institution])),
                suggested_change="Ensure degree, field of study, and dates are clearly listed on one line for ATS readability.",
                safe_mode_label=SuggestionSafeModeLabel.reorganize_existing_content,
                related_job_requirements=[item.value for item in job_analysis.education_requirements[:2]],
                evidence_refs=[EvidenceRef(section="education", item_id=edu.id)],
                editable=True,
            )
        )

    if normalized_cv.certifications and job_analysis.certifications:
        cert = normalized_cv.certifications[0]
        suggestions.append(
            SectionSuggestion(
                suggestion_id=f"{cert.id}_cert_visibility",
                section="certifications",
                target_item_id=cert.id,
                suggestion_type=SuggestionType.reorder_keywords,
                priority=SuggestionPriority.low,
                title="Surface relevant certification terms clearly",
                reason="Certification language should be easy to match against the job requirements",
                current_content=" | ".join(filter(None, [cert.name, cert.issuer])),
                suggested_change="Place the certification name first and keep issuer plus dates concise so ATS parsing is clean.",
                safe_mode_label=SuggestionSafeModeLabel.reorganize_existing_content,
                related_job_requirements=[item.value for item in job_analysis.certifications[:2]],
                evidence_refs=[EvidenceRef(section="certifications", item_id=cert.id)],
                editable=True,
            )
        )

    explicit_missing = [item for item in match_report.missing_requirements if item.source_confidence == ConfidenceLabel.explicit][:3]
    for index, item in enumerate(explicit_missing, start=1):
        suggestions.append(
            SectionSuggestion(
                suggestion_id=f"missing_requirement_{index}",
                section="skills",
                suggestion_type=SuggestionType.add_missing_keyword,
                priority=SuggestionPriority.high,
                title=f"Do not add unsupported requirement: {item.requirement}",
                reason="The job asks for this explicitly, but the current CV does not support it",
                current_content=None,
                suggested_change="Only add this requirement if you can verify it with real experience, project, education, or certification evidence.",
                safe_mode_label=SuggestionSafeModeLabel.missing_requirement_not_supported,
                related_job_requirements=[item.requirement],
                evidence_refs=[],
                editable=True,
            )
        )

    return suggestions[:24]


def _summary_suggestion_text(normalized_cv: NormalizedCV, job_analysis: JobAnalysis) -> str:
    role = job_analysis.target_role_title or "the target role"
    top_skills = unique_preserve(
        normalized_cv.skills.technical_skills
        + normalized_cv.skills.tools
        + normalized_cv.skills.frameworks
        + normalized_cv.skills.languages
    )[:4]
    education = normalized_cv.education[0] if normalized_cv.education else None
    experience_count = len(normalized_cv.work_experience)
    parts = [f"Write a concise professional summary aligned to {role}."]
    if experience_count:
        parts.append(f"Reference {experience_count} relevant work experience entr{'y' if experience_count == 1 else 'ies'}.")
    if education and (education.degree or education.field_of_study):
        parts.append(
            "Mention educational background: "
            + " ".join(filter(None, [education.degree, education.field_of_study])).strip()
            + "."
        )
    if top_skills:
        parts.append(f"Surface real strengths such as {', '.join(top_skills)}.")
    parts.append("Do not invent unsupported achievements or tools.")
    return " ".join(parts)


def _strengthen_bullet_text(current_bullet: str, requirement: str) -> str:
    current_bullet = current_bullet.strip().rstrip(".")
    return f"Rewrite this bullet to make the existing evidence more explicit for {requirement}: '{current_bullet}.' Keep the claim grounded in work already described."
