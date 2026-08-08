from __future__ import annotations

from typing import Any, Dict, Literal

from pydantic import BaseModel, EmailStr, Field, field_validator


SmtpEncryption = Literal["tls", "ssl", "none"]
NotificationType = Literal[
    "signup_welcome",
    "email_verification",
    "premium_started",
    "premium_cancelled",
    "premium_plan_changed",
    "premium_extended",
    "premium_terminated",
    "job_alert",
    "account_suspended",
    "account_deleted",
]


class EmailDeliverySettingsData(BaseModel):
    smtpHost: str
    smtpPort: int = Field(ge=1, le=65535)
    smtpUsername: str
    smtpPassword: str = ""
    smtpEncryption: SmtpEncryption = "tls"
    fromEmail: EmailStr
    fromName: str
    welcomeEmailEnabled: bool = True
    adminActionEmailsEnabled: bool = True
    jobAlertEmailsEnabled: bool = True


class EmailDeliverySettingsEnvelope(BaseModel):
    success: bool = True
    data: EmailDeliverySettingsData
    error: str | None = None
    meta: Dict[str, Any] = Field(default_factory=dict)


class EmailDeliverySettingsPatchRequest(BaseModel):
    smtpHost: str
    smtpPort: int = Field(ge=1, le=65535)
    smtpUsername: str
    smtpPassword: str = ""
    smtpEncryption: SmtpEncryption = "tls"
    fromEmail: EmailStr
    fromName: str
    welcomeEmailEnabled: bool = True
    adminActionEmailsEnabled: bool = True
    jobAlertEmailsEnabled: bool = True

    @field_validator("smtpHost", "smtpUsername", "smtpPassword", "fromName", mode="before")
    @classmethod
    def _strip_strings(cls, value: str | None) -> str:
        if value is None:
            return ""
        return value.strip()

    @field_validator("smtpHost", "smtpUsername", "fromName")
    @classmethod
    def _non_blank_required_fields(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Field cannot be blank")
        return value


class EmailTestRequest(BaseModel):
    to: EmailStr


class QueuedData(BaseModel):
    queued: bool = True


class QueuedEnvelope(BaseModel):
    success: bool = True
    data: QueuedData
    error: str | None = None
    meta: Dict[str, Any] = Field(default_factory=dict)


class NotificationPreferencesPayload(BaseModel):
    emailEnabled: bool = True
    pushEnabled: bool = False
    jobAlertsEnabled: bool = False


class NotificationDispatchRequest(BaseModel):
    userId: str
    email: EmailStr
    type: NotificationType
    title: str
    message: str
    preferences: NotificationPreferencesPayload
    metadata: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("userId", "title", "message", mode="before")
    @classmethod
    def _required_trimmed_strings(cls, value: str) -> str:
        if not isinstance(value, str):
            raise TypeError("Expected string value")
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Field cannot be blank")
        return trimmed


class NotificationDispatchData(BaseModel):
    queued: bool = True
    skipped: bool = False


class NotificationDispatchEnvelope(BaseModel):
    success: bool = True
    data: NotificationDispatchData
    error: str | None = None
    meta: Dict[str, Any] = Field(default_factory=dict)


class AdminJobAlertRequest(BaseModel):
    title: str
    company: str
    location: str
    slug: str
    category: str

    @field_validator("title", "company", "location", "slug", "category", mode="before")
    @classmethod
    def _trimmed_strings(cls, value: str) -> str:
        if not isinstance(value, str):
            raise TypeError("Expected string value")
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Field cannot be blank")
        return trimmed


class JobAlertBatchData(BaseModel):
    queued: int = 0


class JobAlertBatchEnvelope(BaseModel):
    success: bool = True
    data: JobAlertBatchData
    error: str | None = None
    meta: Dict[str, Any] = Field(default_factory=dict)
