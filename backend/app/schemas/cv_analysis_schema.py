from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, model_validator


class ConfidenceLabel(str, Enum):
    explicit = "explicit"
    likely = "likely"
    inferred = "inferred"


class SuggestionPriority(str, Enum):
    high = "high"
    medium = "medium"
    low = "low"


class SuggestionSafeModeLabel(str, Enum):
    rewrite_existing_evidence = "rewrite_existing_evidence"
    reorganize_existing_content = "reorganize_existing_content"
    verify_before_adding = "verify_before_adding"
    missing_requirement_not_supported = "missing_requirement_not_supported"


class SuggestionType(str, Enum):
    rewrite_summary = "rewrite_summary"
    add_missing_keyword = "add_missing_keyword"
    strengthen_bullet = "strengthen_bullet"
    reorder_keywords = "reorder_keywords"
    highlight_relevant_project = "highlight_relevant_project"
    add_metrics_prompt = "add_metrics_prompt"
    clarify_scope = "clarify_scope"
    align_title_language = "align_title_language"
    improve_skills_grouping = "improve_skills_grouping"
    surface_relevant_technology = "surface_relevant_technology"


class RequirementMatchStatus(str, Enum):
    matched = "matched"
    partial = "partial"
    missing = "missing"


class AnalyzeJobFitOptions(BaseModel):
    strict_mode: bool = False
    include_suggestions: bool = True
    include_scores: bool = True
    include_keyword_gaps: bool = True


class StructuredCvInput(BaseModel):
    model_config = {"extra": "allow"}

    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    linkedin: Optional[str] = None
    portfolio: Optional[str] = None
    website: Optional[str] = None
    summary: Optional[str] = None
    experience: List[Dict[str, Any]] = Field(default_factory=list)
    education: List[Dict[str, Any]] = Field(default_factory=list)
    skills: List[str] | Dict[str, Any] = Field(default_factory=list)
    certifications: List[Any] = Field(default_factory=list)
    projects: List[Any] = Field(default_factory=list)


class AnalyzeJobFitRequest(BaseModel):
    raw_cv_text: Optional[str] = None
    structured_cv: Optional[StructuredCvInput | Dict[str, Any]] = None
    job_description: str = Field(min_length=1)
    target_role: Optional[str] = None
    options: AnalyzeJobFitOptions = Field(default_factory=AnalyzeJobFitOptions)

    @model_validator(mode="after")
    def validate_inputs(self) -> "AnalyzeJobFitRequest":
        if not (self.raw_cv_text and self.raw_cv_text.strip()) and not self.structured_cv:
            raise ValueError("At least one of raw_cv_text or structured_cv must be provided")
        return self


class ParseCvRequest(BaseModel):
    raw_cv_text: Optional[str] = None
    structured_cv: Optional[StructuredCvInput | Dict[str, Any]] = None

    @model_validator(mode="after")
    def validate_inputs(self) -> "ParseCvRequest":
        if not (self.raw_cv_text and self.raw_cv_text.strip()) and not self.structured_cv:
            raise ValueError("At least one of raw_cv_text or structured_cv must be provided")
        return self


class ExtractJobRequest(BaseModel):
    job_description: str = Field(min_length=1)
    target_role: Optional[str] = None


class EvidenceRef(BaseModel):
    section: str
    item_id: Optional[str] = None
    bullet_index: Optional[int] = None


class RequirementEvidence(BaseModel):
    requirement: str
    status: RequirementMatchStatus
    source_confidence: ConfidenceLabel | str
    evidence_refs: List[EvidenceRef] = Field(default_factory=list)
    notes: Optional[str] = None


class NormalizedPersonalInfo(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    linkedin: Optional[str] = None
    portfolio: Optional[str] = None
    website: Optional[str] = None


class NormalizedSkills(BaseModel):
    technical_skills: List[str] = Field(default_factory=list)
    soft_skills: List[str] = Field(default_factory=list)
    tools: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    frameworks: List[str] = Field(default_factory=list)
    databases: List[str] = Field(default_factory=list)
    cloud: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)


class NormalizedWorkExperience(BaseModel):
    id: str
    company: Optional[str] = None
    job_title: Optional[str] = None
    employment_type: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    is_current: bool = False
    bullets: List[str] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)
    achievements: List[str] = Field(default_factory=list)
    raw_text: Optional[str] = None


class NormalizedProject(BaseModel):
    id: str
    name: Optional[str] = None
    role: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    description: Optional[str] = None
    bullets: List[str] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)
    link: Optional[str] = None


class NormalizedEducation(BaseModel):
    id: str
    institution: Optional[str] = None
    degree: Optional[str] = None
    field_of_study: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    grade: Optional[str] = None
    location: Optional[str] = None


class NormalizedCertification(BaseModel):
    id: str
    name: Optional[str] = None
    issuer: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    credential_id: Optional[str] = None


class AdditionalSections(BaseModel):
    awards: List[str] = Field(default_factory=list)
    publications: List[str] = Field(default_factory=list)
    volunteering: List[str] = Field(default_factory=list)
    interests: List[str] = Field(default_factory=list)
    custom_sections: Dict[str, List[str]] = Field(default_factory=dict)


class NormalizedCV(BaseModel):
    personal_info: NormalizedPersonalInfo
    professional_summary: Optional[str] = None
    skills: NormalizedSkills
    work_experience: List[NormalizedWorkExperience] = Field(default_factory=list)
    projects: List[NormalizedProject] = Field(default_factory=list)
    education: List[NormalizedEducation] = Field(default_factory=list)
    certifications: List[NormalizedCertification] = Field(default_factory=list)
    additional_sections: AdditionalSections = Field(default_factory=AdditionalSections)
    parser_warnings: List[str] = Field(default_factory=list)
    parser_source: str = "heuristic"
    parser_confidence_score: int = 0
    parser_section_confidence: Dict[str, int] = Field(default_factory=dict)
    low_confidence_sections: List[str] = Field(default_factory=list)
    review_recommendations: List[str] = Field(default_factory=list)


class ClassifiedRequirementItem(BaseModel):
    value: str
    source_confidence: ConfidenceLabel | str


class JobAnalysis(BaseModel):
    target_role_title: Optional[str] = None
    seniority_level: Optional[str] = None
    company_name: Optional[str] = None
    employment_type: Optional[str] = None
    industry_domain: Optional[str] = None
    responsibilities: List[ClassifiedRequirementItem] = Field(default_factory=list)
    required_skills: List[ClassifiedRequirementItem] = Field(default_factory=list)
    preferred_skills: List[ClassifiedRequirementItem] = Field(default_factory=list)
    required_tools: List[ClassifiedRequirementItem] = Field(default_factory=list)
    required_frameworks: List[ClassifiedRequirementItem] = Field(default_factory=list)
    required_languages: List[ClassifiedRequirementItem] = Field(default_factory=list)
    required_cloud: List[ClassifiedRequirementItem] = Field(default_factory=list)
    required_databases: List[ClassifiedRequirementItem] = Field(default_factory=list)
    soft_skills: List[ClassifiedRequirementItem] = Field(default_factory=list)
    certifications: List[ClassifiedRequirementItem] = Field(default_factory=list)
    education_requirements: List[ClassifiedRequirementItem] = Field(default_factory=list)
    experience_requirements: List[ClassifiedRequirementItem] = Field(default_factory=list)
    keywords: List[ClassifiedRequirementItem] = Field(default_factory=list)
    action_verbs: List[str] = Field(default_factory=list)
    domain_terms: List[str] = Field(default_factory=list)
    job_summary: str = ""
    extraction_warnings: List[str] = Field(default_factory=list)


class SectionScores(BaseModel):
    summary: int = 0
    skills: int = 0
    work_experience: int = 0
    projects: int = 0
    education: int = 0
    certifications: int = 0


class MatchReport(BaseModel):
    overall_match_score: int
    ATS_score_estimate: int
    keyword_match_score: int
    content_strength_score: int
    section_scores: SectionScores
    matched_requirements: List[RequirementEvidence] = Field(default_factory=list)
    partially_matched_requirements: List[RequirementEvidence] = Field(default_factory=list)
    missing_requirements: List[RequirementEvidence] = Field(default_factory=list)
    strong_evidence: List[RequirementEvidence] = Field(default_factory=list)
    weak_evidence: List[RequirementEvidence] = Field(default_factory=list)
    keyword_gaps: List[str] = Field(default_factory=list)
    recruiter_concerns: List[str] = Field(default_factory=list)
    formatting_or_ats_flags: List[str] = Field(default_factory=list)
    high_priority_fixes: List[str] = Field(default_factory=list)
    quick_wins: List[str] = Field(default_factory=list)


class SectionSuggestion(BaseModel):
    suggestion_id: str
    section: str
    target_item_id: Optional[str] = None
    suggestion_type: SuggestionType
    priority: SuggestionPriority
    title: str
    reason: str
    current_content: Optional[str] = None
    suggested_change: str
    safe_mode_label: SuggestionSafeModeLabel
    related_job_requirements: List[str] = Field(default_factory=list)
    evidence_refs: List[EvidenceRef] = Field(default_factory=list)
    editable: bool = True


class AnalysisMetadata(BaseModel):
    version: str = "phase1"
    generated_at: datetime
    warnings: List[str] = Field(default_factory=list)


class AnalyzeJobFitResponse(BaseModel):
    normalized_cv: NormalizedCV
    job_analysis: JobAnalysis
    match_report: MatchReport
    section_suggestions: List[SectionSuggestion] = Field(default_factory=list)
    metadata: AnalysisMetadata
