from functools import lru_cache
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    environment: str = "dev"
    groq_api_key: str | None = None
    groq_model: str = "openai/gpt-oss-120b"
    redis_url: str | None = None
    jobs_api_url: str | None = None
    max_upload_mb: int = 5
    rate_limit_per_minute: int = 60
    auth_disabled: bool = False
    auth_test_user_id: str = "local-test-user"

    firebase_project_id: str | None = None
    firebase_credentials_path: str | None = None
    cors_allow_origins: str = "*"
    google_play_package_name: str | None = None
    google_play_service_account_path: str | None = None
    google_play_service_account_json: str | None = None
    stripe_test_secret_key: str | None = None
    stripe_test_webhook_secret: str | None = None
    stripe_test_premium_product_id: str | None = None
    stripe_live_secret_key: str | None = None
    stripe_live_webhook_secret: str | None = None
    stripe_live_premium_product_id: str | None = None
    stripe_checkout_success_url: str | None = None
    stripe_checkout_cancel_url: str | None = None
    smtp_password: str | None = None
    marketing_brevo_api_key: str | None = None
    marketing_token_secret: str | None = None
    marketing_webhook_secret: str | None = None
    marketing_from_email: str = "support@cvoptimizer.com"
    marketing_public_url: str = "https://cvoptimizer.com"
    # Enable only after URL log redaction and provider DKIM header checks.
    marketing_one_click_enabled: bool = False
    marketing_worker_audience: str | None = None
    marketing_worker_service_account: str | None = None
    smtp_password_secret_id: str = "cvoptimizer-smtp-password"
    web_proxy_secret: str | None = None
    owner_admin_emails: str = "nexanestltd4@gmail.com"
    website_point_bypass_origins: str | None = (
        "http://localhost:3000,http://localhost:8081,https://cvoptimizer.com,https://www.cvoptimizer.com"
    )

    @field_validator(
        "groq_api_key",
        "groq_model",
        "redis_url",
        "jobs_api_url",
        "firebase_project_id",
        "firebase_credentials_path",
        "cors_allow_origins",
        "google_play_package_name",
        "google_play_service_account_path",
        "google_play_service_account_json",
        "stripe_test_secret_key",
        "stripe_test_webhook_secret",
        "stripe_test_premium_product_id",
        "stripe_live_secret_key",
        "stripe_live_webhook_secret",
        "stripe_live_premium_product_id",
        "stripe_checkout_success_url",
        "stripe_checkout_cancel_url",
        "smtp_password",
        "smtp_password_secret_id",
        "web_proxy_secret",
        "website_point_bypass_origins",
        mode="before",
    )
    @classmethod
    def strip_string_settings(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
