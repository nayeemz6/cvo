from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Dict, List, Optional

from pydantic import BaseModel, Field, model_validator

from app.schemas.cv_analysis_schema import (
    AnalyzeJobFitResponse,
    AnalysisMetadata,
    EvidenceRef,
    JobAnalysis,
    MatchReport,
    NormalizedCV,
    SectionSuggestion,
    SuggestionSafeModeLabel,
)


class RewriteTone(str, Enum):
    professional = "professional"
    confident = "confident"
    concise = "concise"


class RewriteStyle(str, Enum):
    ats_safe = "ATS-safe"
    impact_focused = "impact-focused"
    balanced = "balanced"


class RewriteSpelling(str, Enum):
    uk = "uk"
    us = "us"


class RewriteMaxLength(str, Enum):
    short = "short"
    medium = "medium"
    expanded = "expanded"


class RewriteStatus(str, Enum):
    success = "success"
    unsupported = "unsupported"
    needs_user_input = "needs_user_input"


class RewriteConfidence(str, Enum):
    high = "high"
    medium = "medium"
    low = "low"


class RewriteTarget(BaseModel):
    section: str
    target_item_id: Optional[str] = None
    target_bullet_index: Optional[int] = Field(default=None, ge=0)
    suggestion_id: Optional[str] = None


class RewriteOptions(BaseModel):
    tone: RewriteTone = RewriteTone.professional
    style: RewriteStyle = RewriteStyle.ats_safe
    spelling: RewriteSpelling = RewriteSpelling.uk
    max_length: RewriteMaxLength = RewriteMaxLength.medium
    preserve_brevity: bool = True
    strict_grounding: bool = True


class RewriteResult(BaseModel):
    rewrite_id: str
    suggestion_id: Optional[str] = None
    section: str
    target_item_id: Optional[str] = None
    target_bullet_index: Optional[int] = None
    original: Optional[str] = None
    rewritten: Optional[str] = None
    explanation: str
    safe_mode_label: SuggestionSafeModeLabel
    grounding_evidence: List[EvidenceRef] = Field(default_factory=list)
    related_job_requirements: List[str] = Field(default_factory=list)
    status: RewriteStatus
    confidence: RewriteConfidence
    needs_user_input_prompt: Optional[str] = None


class RewriteSectionsRequest(BaseModel):
    normalized_cv: NormalizedCV
    job_analysis: JobAnalysis
    match_report: MatchReport
    section_suggestions: List[SectionSuggestion] = Field(default_factory=list)
    selected_suggestion_ids: List[str] = Field(default_factory=list)
    selected_targets: List[RewriteTarget] = Field(default_factory=list)
    options: RewriteOptions = Field(default_factory=RewriteOptions)

    @model_validator(mode="after")
    def validate_selections(self) -> "RewriteSectionsRequest":
        if not self.selected_suggestion_ids and not self.selected_targets:
            raise ValueError("At least one of selected_suggestion_ids or selected_targets must be provided")
        return self


class RewriteSectionsResponse(BaseModel):
    rewrites: List[RewriteResult] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    metadata: AnalysisMetadata


class AcceptedRewrite(BaseModel):
    rewrite_id: str
    suggestion_id: Optional[str] = None
    section: str
    target_item_id: Optional[str] = None
    target_bullet_index: Optional[int] = Field(default=None, ge=0)
    rewritten: str = Field(min_length=1)


class ApplyRewritesRequest(BaseModel):
    normalized_cv: NormalizedCV
    accepted_rewrites: List[AcceptedRewrite] = Field(default_factory=list)
    merge_strategy: Optional[str] = None

    @model_validator(mode="after")
    def validate_rewrites(self) -> "ApplyRewritesRequest":
        if not self.accepted_rewrites:
            raise ValueError("accepted_rewrites must contain at least one rewrite")
        return self


class ApplyRewritesResponse(BaseModel):
    final_structured_cv: NormalizedCV
    final_render_text: Optional[str] = None
    applied_rewrite_ids: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    metadata: AnalysisMetadata = Field(
        default_factory=lambda: AnalysisMetadata(version="phase2", generated_at=datetime.utcnow(), warnings=[])
    )


class RewriteFromAnalysisRequest(AnalyzeJobFitResponse):
    selected_suggestion_ids: List[str] = Field(default_factory=list)
    selected_targets: List[RewriteTarget] = Field(default_factory=list)
    options: RewriteOptions = Field(default_factory=RewriteOptions)


class SaveOptimizeStateRequest(BaseModel):
    selected_suggestion_ids: List[str] = Field(default_factory=list)
    accepted_rewrite_ids: List[str] = Field(default_factory=list)
    rejected_rewrite_ids: List[str] = Field(default_factory=list)
    edited_rewrites: Dict[str, str] = Field(default_factory=dict)
    final_template_id: Optional[str] = None
