from __future__ import annotations
from typing import List, Optional
from pydantic import BaseModel, Field, EmailStr


class ExperienceItem(BaseModel):
    company: Optional[str] = None
    role: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    location: Optional[str] = None
    highlights: List[str] = Field(default_factory=list)


class EducationItem(BaseModel):
    institution: Optional[str] = None
    degree: Optional[str] = None
    field: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class StructuredCV(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    summary: Optional[str] = None
    experience: List[ExperienceItem] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)
    skills: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)


class CVProcessRequest(BaseModel):
    cv_data: Optional[StructuredCV] = None
    job_description: Optional[str] = None


class ATSRequest(BaseModel):
    cv_text: str
    job_description: str


class CoverLetterRequest(BaseModel):
    cv_text: str
    job_description: str
    tone: str = Field(default="formal", pattern="^(formal|confident|concise)$")
    length: str = Field(default="standard", pattern="^(short|standard|detailed)$")
    full_name: Optional[str] = None


class CoverLetterExportRequest(BaseModel):
    template_id: str = Field(default="default", pattern="^(default|modern_letter|serif_letter)$")
