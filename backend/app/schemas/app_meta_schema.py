from pydantic import BaseModel


class AboutSettings(BaseModel):
    company_name: str
    website_url: str
    support_email: str
    privacy_policy_url: str
    terms_of_service_url: str
    eula_url: str
