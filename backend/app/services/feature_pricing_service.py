from __future__ import annotations

from app.core.firebase import get_firestore
from app.schemas.feature_pricing_schema import FeaturePricingPatchRequest, FeaturePricingSettings


DEFAULT_FEATURE_PRICING = FeaturePricingSettings(
    optimize_analysis_cost=20,
    optimize_pdf_export_cost=0,
    cover_letter_generation_cost=10,
    cover_letter_pdf_export_cost=90,
    build_cv_download_cost=0,
)


class FeaturePricingService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._doc = self._db.collection("app_settings").document("feature_pricing")

    def get_settings(self) -> FeaturePricingSettings:
        snapshot = self._doc.get()
        payload = snapshot.to_dict() or {}
        merged = {
            **DEFAULT_FEATURE_PRICING.model_dump(mode="json"),
            **{key: value for key, value in payload.items() if value is not None},
        }
        settings = FeaturePricingSettings.model_validate(merged)

        missing_defaults = {
            key: value
            for key, value in settings.model_dump(mode="json").items()
            if payload.get(key) is None
        }
        if missing_defaults:
            self._doc.set(missing_defaults, merge=True)

        return settings

    def update_settings(self, req: FeaturePricingPatchRequest) -> FeaturePricingSettings:
        current = self.get_settings().model_dump(mode="json")
        patch = req.model_dump(exclude_none=True)
        merged = {**current, **patch}
        settings = FeaturePricingSettings.model_validate(merged)
        self._doc.set(settings.model_dump(mode="json"), merge=True)
        return settings
