from fastapi import APIRouter, Depends

from app.core.firebase import get_firestore
from app.core.security import rate_limit
from app.schemas.app_meta_schema import AboutSettings
from app.schemas.feature_pricing_schema import FeaturePricingSettings
from app.services.feature_pricing_service import FeaturePricingService


router = APIRouter()
feature_pricing_service = FeaturePricingService()

DEFAULT_ABOUT_SETTINGS = AboutSettings(
    company_name="Nexa Nest LTD",
    website_url="https://cvoptimizer.com",
    support_email="support@cvoptimizer.com",
    privacy_policy_url="https://cvoptimizer.com/privacy-policy",
    terms_of_service_url="https://cvoptimizer.com/terms-and-conditions",
    eula_url="https://cvoptimizer.com/eula",
)


def _pick_first(payload: dict, *keys: str) -> str | None:
    for key in keys:
        value = payload.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


@router.get("/about", response_model=AboutSettings, dependencies=[Depends(rate_limit)])
async def get_about_settings():
    db = get_firestore()
    snapshot = db.collection("app_settings").document("about").get()
    payload = snapshot.to_dict() or {}

    return AboutSettings(
        company_name=_pick_first(payload, "company_name", "companyName") or DEFAULT_ABOUT_SETTINGS.company_name,
        website_url=_pick_first(payload, "website_url", "websiteUrl", "website") or DEFAULT_ABOUT_SETTINGS.website_url,
        support_email=_pick_first(payload, "support_email", "supportEmail", "contact_email", "contactEmail") or DEFAULT_ABOUT_SETTINGS.support_email,
        privacy_policy_url=_pick_first(payload, "privacy_policy_url", "privacyPolicyUrl", "privacy_policy", "privacyPolicy") or DEFAULT_ABOUT_SETTINGS.privacy_policy_url,
        terms_of_service_url=_pick_first(payload, "terms_of_service_url", "termsOfServiceUrl", "terms_url", "termsUrl", "terms_of_service", "termsOfService") or DEFAULT_ABOUT_SETTINGS.terms_of_service_url,
        eula_url=_pick_first(payload, "eula_url", "eulaUrl", "eula") or DEFAULT_ABOUT_SETTINGS.eula_url,
    )


@router.get("/feature-pricing", response_model=FeaturePricingSettings, dependencies=[Depends(rate_limit)])
async def get_feature_pricing():
    return feature_pricing_service.get_settings()
