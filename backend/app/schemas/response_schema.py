from __future__ import annotations
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class CVProcessResponse(BaseModel):
    optimized_cv_text: str
    structured_cv: Dict[str, Any]
    suggested_skills: List[str] = Field(default_factory=list)
    improvements: List[str] = Field(default_factory=list)
    confidence: float


class ATSResponse(BaseModel):
    score: int
    keyword_match_percentage: float
    matched_keywords: List[str]
    missing_keywords: List[str]
    suggestions: List[str]


class CoverLetterResponse(BaseModel):
    id: Optional[str] = None
    cover_letter: str
    target_role: Optional[str] = None
    company_name: Optional[str] = None
    generated_at: Optional[str] = None


class JobItem(BaseModel):
    title: str
    company: str
    location: str
    description: str
    url: str


class ErrorResponse(BaseModel):
    detail: str
