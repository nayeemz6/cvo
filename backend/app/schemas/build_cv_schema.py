from __future__ import annotations
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class BuildCVStatus(str, Enum):
    draft = "draft"
    complete = "complete"
    archived = "archived"


class EmploymentType(str, Enum):
    full_time = "full_time"
    part_time = "part_time"
    contract = "contract"
    internship = "internship"
    freelance = "freelance"
    temporary = "temporary"


class ToneType(str, Enum):
    formal = "formal"
    confident = "confident"
    concise = "concise"


class AISuggestionType(str, Enum):
    skills = "skills"
    experience_bullets = "experience_bullets"
    technologies = "technologies"
    education_bullets = "education_bullets"
    education_details = "education_details"
    summary = "summary"
    custom = "custom"


class TemplateId(str, Enum):
    default = "default"
    modern = "modern"
    classic = "classic"
    technical_sidebar = "technical_sidebar"
    executive_clean = "executive_clean"
    minimal_serif = "minimal_serif"
    graduate_starter = "graduate_starter"
    consulting_brief = "consulting_brief"
    creative_minimal = "creative_minimal"
    academic_research = "academic_research"
    operations_dense = "operations_dense"


class ThemeType(str, Enum):
    professional = "professional"
    minimal = "minimal"
    creative = "creative"


class PageLimitMode(str, Enum):
    strict_one_page = "strict_one_page"
    flexible_two_page = "flexible_two_page"
    no_limit = "no_limit"


class CVMode(str, Enum):
    tech = "tech"
    general = "general"


class PersonalInfoData(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    linkedin: Optional[str] = None
    github: Optional[str] = None
    portfolio: Optional[str] = None


class TargetData(BaseModel):
    target_role: Optional[str] = None
    target_industry: Optional[str] = None
    summary: Optional[str] = None
    tone: ToneType = ToneType.formal


class PreferencesData(BaseModel):
    template_id: TemplateId = TemplateId.default
    theme: ThemeType = ThemeType.professional
    page_limit_mode: PageLimitMode = PageLimitMode.flexible_two_page
    include_photo: bool = False
    cv_mode: CVMode = CVMode.general


class SkillsData(BaseModel):
    skills: List[str] = Field(default_factory=list)


class WorkExperienceItem(BaseModel):
    id: str
    company: Optional[str] = None
    role: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    is_current: bool = False
    employment_type: EmploymentType = EmploymentType.full_time
    bullets: List[str] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)


class EducationItem(BaseModel):
    id: str
    institution: Optional[str] = None
    degree: Optional[str] = None
    field: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    grade: Optional[str] = None
    details: Optional[str] = None


class ProjectItem(BaseModel):
    id: str
    name: Optional[str] = None
    role: Optional[str] = None
    description: Optional[str] = None
    link: Optional[str] = None
    technologies: List[str] = Field(default_factory=list)


class CertificationItem(BaseModel):
    id: str
    name: Optional[str] = None
    issuer: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    credential_id: Optional[str] = None
    credential_url: Optional[str] = None
    notes: Optional[str] = None


class AdditionalSectionItem(BaseModel):
    id: str
    title: str
    content: Optional[str] = None


class ExportOptionsData(BaseModel):
    template_id: TemplateId = TemplateId.default
    theme: ThemeType = ThemeType.professional
    page_limit_mode: PageLimitMode = PageLimitMode.flexible_two_page


class BuildCVCreateRequest(BaseModel):
    version_name: Optional[str] = None
    status: BuildCVStatus = BuildCVStatus.draft
    target: TargetData = Field(default_factory=TargetData)
    personal_info: PersonalInfoData = Field(default_factory=PersonalInfoData)
    preferences: PreferencesData = Field(default_factory=PreferencesData)
    work_experience: List[WorkExperienceItem] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)
    skills: SkillsData = Field(default_factory=SkillsData)
    projects: List[ProjectItem] = Field(default_factory=list)
    certifications: List[CertificationItem] = Field(default_factory=list)
    additional_sections: List[AdditionalSectionItem] = Field(default_factory=list)
    ai_metadata: Dict[str, Any] = Field(default_factory=dict)
    export_options: ExportOptionsData = Field(default_factory=ExportOptionsData)


class BuildCVReplaceRequest(BaseModel):
    version_name: Optional[str] = None
    status: BuildCVStatus = BuildCVStatus.draft
    target: TargetData = Field(default_factory=TargetData)
    personal_info: PersonalInfoData = Field(default_factory=PersonalInfoData)
    preferences: PreferencesData = Field(default_factory=PreferencesData)
    work_experience: List[WorkExperienceItem] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)
    skills: SkillsData = Field(default_factory=SkillsData)
    projects: List[ProjectItem] = Field(default_factory=list)
    certifications: List[CertificationItem] = Field(default_factory=list)
    additional_sections: List[AdditionalSectionItem] = Field(default_factory=list)
    ai_metadata: Dict[str, Any] = Field(default_factory=dict)
    export_options: ExportOptionsData = Field(default_factory=ExportOptionsData)


class BuildCVResponse(BaseModel):
    id: str
    user_id: str
    version_name: str
    status: BuildCVStatus
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    source_type: str = "build_cv"
    target: TargetData
    personal_info: PersonalInfoData
    preferences: PreferencesData
    work_experience: List[WorkExperienceItem]
    education: List[EducationItem]
    skills: SkillsData
    projects: List[ProjectItem]
    certifications: List[CertificationItem]
    additional_sections: List[AdditionalSectionItem]
    ai_metadata: Dict[str, Any]
    export_options: ExportOptionsData


class PersonalInfoUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    linkedin: Optional[str] = None
    github: Optional[str] = None
    portfolio: Optional[str] = None


class TargetUpdateRequest(BaseModel):
    target_role: Optional[str] = None
    target_industry: Optional[str] = None
    summary: Optional[str] = None
    tone: Optional[ToneType] = None


class PreferencesUpdateRequest(BaseModel):
    template_id: Optional[TemplateId] = None
    theme: Optional[ThemeType] = None
    page_limit_mode: Optional[PageLimitMode] = None
    include_photo: Optional[bool] = None
    cv_mode: Optional[CVMode] = None


class SkillsUpdateRequest(BaseModel):
    skills: Optional[List[str]] = None


class WorkExperienceCreateRequest(BaseModel):
    company: Optional[str] = None
    role: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    is_current: bool = False
    employment_type: EmploymentType = EmploymentType.full_time
    bullets: List[str] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)


class WorkExperienceUpdateRequest(BaseModel):
    company: Optional[str] = None
    role: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    is_current: Optional[bool] = None
    employment_type: Optional[EmploymentType] = None
    bullets: Optional[List[str]] = None
    technologies: Optional[List[str]] = None


class EducationCreateRequest(BaseModel):
    institution: Optional[str] = None
    degree: Optional[str] = None
    field: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    grade: Optional[str] = None
    details: Optional[str] = None


class EducationUpdateRequest(BaseModel):
    institution: Optional[str] = None
    degree: Optional[str] = None
    field: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    grade: Optional[str] = None
    details: Optional[str] = None


class ProjectCreateRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    description: Optional[str] = None
    link: Optional[str] = None
    technologies: List[str] = Field(default_factory=list)


class ProjectUpdateRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    description: Optional[str] = None
    link: Optional[str] = None
    technologies: Optional[List[str]] = None


class CertificationCreateRequest(BaseModel):
    name: Optional[str] = None
    issuer: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    credential_id: Optional[str] = None
    credential_url: Optional[str] = None
    notes: Optional[str] = None


class CertificationUpdateRequest(BaseModel):
    name: Optional[str] = None
    issuer: Optional[str] = None
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    credential_id: Optional[str] = None
    credential_url: Optional[str] = None
    notes: Optional[str] = None


class AdditionalSectionCreateRequest(BaseModel):
    title: str
    content: Optional[str] = None


class AdditionalSectionUpdateRequest(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None


class AIGenerateSummaryRequest(BaseModel):
    job_description: Optional[str] = None
    tone: ToneType = ToneType.formal


class AIRewriteExperienceRequest(BaseModel):
    experience_id: Optional[str] = None
    target_role: Optional[str] = None


class AISuggestSkillsRequest(BaseModel):
    job_description: Optional[str] = None
    max_skills: int = Field(default=10, ge=1, le=30)


class AIDetectGapsRequest(BaseModel):
    job_description: Optional[str] = None


class AIReviewRequest(BaseModel):
    job_description: Optional[str] = None


class AITargetRoleRequest(BaseModel):
    desired_role: Optional[str] = None
    job_description: Optional[str] = None


class AIGenerateSuggestionRequest(BaseModel):
    suggestion_type: AISuggestionType = AISuggestionType.custom
    prompt: str = Field(min_length=8, max_length=4000)
    section_id: Optional[str] = None
    job_description: Optional[str] = None
    tone: Optional[ToneType] = None
    max_items: int = Field(default=5, ge=1, le=20)
    context: Dict[str, Any] = Field(default_factory=dict)
    draft_cv: Optional[Dict[str, Any]] = None
    save_to_cv: bool = False
    save_field: Optional[str] = None


class BuildCVEnvelopeResponse(BaseModel):
    success: bool = True
    message: str
    data: Any = None
