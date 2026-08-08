from __future__ import annotations

from pydantic import BaseModel, Field


class FeaturePricingSettings(BaseModel):
    optimize_analysis_cost: int = Field(ge=0)
    optimize_pdf_export_cost: int = Field(ge=0)
    cover_letter_generation_cost: int = Field(ge=0)
    cover_letter_pdf_export_cost: int = Field(ge=0)
    build_cv_download_cost: int = Field(ge=0)


class FeaturePricingPatchRequest(BaseModel):
    optimize_analysis_cost: int | None = Field(default=None, ge=0)
    optimize_pdf_export_cost: int | None = Field(default=None, ge=0)
    cover_letter_generation_cost: int | None = Field(default=None, ge=0)
    cover_letter_pdf_export_cost: int | None = Field(default=None, ge=0)
    build_cv_download_cost: int | None = Field(default=None, ge=0)
