from __future__ import annotations

import logging
import smtplib
import socket
import time
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr
from typing import Any, Dict

from fastapi import HTTPException
from jinja2 import DictLoader, Environment, select_autoescape

from app.core.config import get_settings
from app.core.firebase import get_firestore
from app.schemas.email_schema import (
    AdminJobAlertRequest,
    EmailDeliverySettingsData,
    EmailDeliverySettingsEnvelope,
    EmailDeliverySettingsPatchRequest,
    NotificationDispatchData,
    NotificationDispatchEnvelope,
    NotificationDispatchRequest,
    NotificationPreferencesPayload,
    QueuedData,
    QueuedEnvelope,
)
from app.utils.validators import safe_email


logger = logging.getLogger(__name__)

DEFAULT_EMAIL_DELIVERY = EmailDeliverySettingsData(
    smtpHost="smtp-relay.brevo.com",
    smtpPort=587,
    smtpUsername="a77056001@smtp-brevo.com",
    smtpPassword="",
    smtpEncryption="tls",
    fromEmail="support@cvoptimizer.com",
    fromName="CVOPTIMIZER",
    welcomeEmailEnabled=True,
    adminActionEmailsEnabled=True,
    jobAlertEmailsEnabled=True,
)

EMAIL_TEMPLATES = {
    "base.html": """
<!doctype html>
<html>
  <body style="margin:0;background:#f5f7fb;font-family:Arial,sans-serif;color:#0f172a;">
    <div style="max-width:640px;margin:0 auto;padding:32px 20px;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;overflow:hidden;">
        <div style="padding:24px 28px;background:linear-gradient(135deg,#0f172a,#1d4ed8);color:#ffffff;">
          <div style="font-size:12px;letter-spacing:1.6px;font-weight:700;opacity:.85;">CVOPTIMIZER</div>
          <div style="margin-top:8px;font-size:28px;line-height:1.2;font-weight:800;">{{ hero_title }}</div>
          {% if hero_subtitle %}
          <div style="margin-top:8px;font-size:15px;line-height:1.6;opacity:.92;">{{ hero_subtitle }}</div>
          {% endif %}
        </div>
        <div style="padding:28px;">
          {% block body %}{% endblock %}
        </div>
      </div>
      <div style="padding:16px 4px 0;color:#64748b;font-size:12px;line-height:1.6;">
        Sent by CVOPTIMIZER. If you need help, reply to {{ support_email }}.
      </div>
    </div>
  </body>
</html>
""",
    "generic.html": """
{% extends "base.html" %}
{% block body %}
  <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">{{ message }}</p>
  {% if cta_url %}
  <p style="margin:24px 0 0;">
    <a href="{{ cta_url }}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:700;">{{ cta_label or "Open CVOPTIMIZER" }}</a>
  </p>
  {% endif %}
{% endblock %}
""",
    "job_alert.html": """
{% extends "base.html" %}
{% block body %}
  <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">{{ message }}</p>
  <div style="border:1px solid #dbeafe;background:#f8fbff;border-radius:16px;padding:18px 20px;">
    <div style="font-size:20px;font-weight:800;color:#0f172a;">{{ metadata.title }}</div>
    <div style="margin-top:8px;font-size:14px;color:#334155;">{{ metadata.company }} · {{ metadata.location }}</div>
    <div style="margin-top:8px;font-size:13px;color:#64748b;text-transform:uppercase;letter-spacing:.8px;">{{ metadata.category }}</div>
  </div>
  {% if cta_url %}
  <p style="margin:24px 0 0;">
    <a href="{{ cta_url }}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:700;">View Job</a>
  </p>
  {% endif %}
{% endblock %}
""",
}

EMAIL_COPY: Dict[str, Dict[str, str]] = {
    "signup_welcome": {
        "hero_title": "Welcome to CVOPTIMIZER",
        "hero_subtitle": "Your CV workspace is ready.",
    },
    "email_verification": {
        "hero_title": "Verify your email",
        "hero_subtitle": "Confirm your email address to secure your account.",
    },
    "premium_started": {
        "hero_title": "Premium is active",
        "hero_subtitle": "Your premium access is now live.",
    },
    "premium_cancelled": {
        "hero_title": "Premium cancellation scheduled",
        "hero_subtitle": "Your premium access stays active until the end of the billing period.",
    },
    "premium_plan_changed": {
        "hero_title": "Premium plan updated",
        "hero_subtitle": "Your subscription changes are now in effect.",
    },
    "premium_extended": {
        "hero_title": "Premium extended",
        "hero_subtitle": "Your premium access has been extended.",
    },
    "premium_terminated": {
        "hero_title": "Premium ended",
        "hero_subtitle": "Your premium access is no longer active.",
    },
    "job_alert": {
        "hero_title": "New job alert",
        "hero_subtitle": "A role matching your alerts is available now.",
    },
    "account_suspended": {
        "hero_title": "Account suspended",
        "hero_subtitle": "Your account access has been restricted.",
    },
    "account_deleted": {
        "hero_title": "Account deleted",
        "hero_subtitle": "Your account has been removed.",
    },
}


@dataclass
class _ResolvedEmailConfig:
    smtp_host: str
    smtp_port: int
    smtp_username: str
    smtp_password: str
    smtp_encryption: str
    from_email: str
    from_name: str
    welcome_email_enabled: bool
    admin_action_emails_enabled: bool
    job_alert_emails_enabled: bool


class EmailService:
    def __init__(self) -> None:
        self._db = get_firestore()
        self._users = self._db.collection("users")
        self._settings_doc = self._db.collection("app_settings").document("email_delivery")
        self._template_env = Environment(
            loader=DictLoader(EMAIL_TEMPLATES),
            autoescape=select_autoescape(["html", "xml"]),
        )

    def _project_id(self) -> str | None:
        settings = get_settings()
        return settings.firebase_project_id

    def _secret_id(self) -> str:
        settings = get_settings()
        return settings.smtp_password_secret_id or "cvoptimizer-smtp-password"

    def _load_public_settings(self) -> EmailDeliverySettingsData:
        snapshot = self._settings_doc.get()
        payload = snapshot.to_dict() or {}
        merged = {
            **DEFAULT_EMAIL_DELIVERY.model_dump(),
            **{key: value for key, value in payload.items() if value is not None},
        }
        merged["smtpPassword"] = ""
        settings = EmailDeliverySettingsData.model_validate(merged)

        missing_defaults = {
            key: value
            for key, value in settings.model_dump().items()
            if key != "smtpPassword" and payload.get(key) is None
        }
        if missing_defaults:
            self._settings_doc.set(missing_defaults, merge=True)
        return settings

    def get_settings_envelope(self) -> EmailDeliverySettingsEnvelope:
        return EmailDeliverySettingsEnvelope(data=self._load_public_settings())

    def _secret_client(self):
        try:
            from google.cloud import secretmanager
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Secret Manager client unavailable: {exc}")
        return secretmanager.SecretManagerServiceClient()

    def _secret_parent(self) -> str:
        project_id = self._project_id()
        if not project_id:
            raise HTTPException(status_code=503, detail="Firebase project id is required for SMTP secret storage")
        return f"projects/{project_id}"

    def _secret_name(self) -> str:
        return f"{self._secret_parent()}/secrets/{self._secret_id()}"

    def _read_secret(self) -> str:
        settings = get_settings()
        if settings.smtp_password:
            return settings.smtp_password

        try:
            client = self._secret_client()
            response = client.access_secret_version(request={"name": f"{self._secret_name()}/versions/latest"})
            return response.payload.data.decode("utf-8")
        except HTTPException:
            raise
        except Exception:
            return ""

    def _write_secret(self, password: str) -> None:
        if not password:
            return

        client = self._secret_client()
        secret_name = self._secret_name()
        try:
            client.get_secret(request={"name": secret_name})
        except Exception:
            try:
                client.create_secret(
                    request={
                        "parent": self._secret_parent(),
                        "secret_id": self._secret_id(),
                        "secret": {"replication": {"automatic": {}}},
                    }
                )
            except Exception as exc:
                raise HTTPException(status_code=503, detail=f"Unable to create SMTP secret: {exc}")

        try:
            client.add_secret_version(
                request={
                    "parent": secret_name,
                    "payload": {"data": password.encode("utf-8")},
                }
            )
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Unable to store SMTP secret: {exc}")

    def update_settings(self, req: EmailDeliverySettingsPatchRequest) -> EmailDeliverySettingsEnvelope:
        patch = req.model_dump()
        password = patch.pop("smtpPassword", "").strip()
        self._settings_doc.set(patch, merge=True)
        if password:
            self._write_secret(password)
        return self.get_settings_envelope()

    def _resolved_config(self) -> _ResolvedEmailConfig:
        public = self._load_public_settings()
        password = self._read_secret()
        if not password:
            raise HTTPException(status_code=503, detail="SMTP password is not configured")
        return _ResolvedEmailConfig(
            smtp_host=public.smtpHost,
            smtp_port=public.smtpPort,
            smtp_username=public.smtpUsername,
            smtp_password=password,
            smtp_encryption=public.smtpEncryption,
            from_email=str(public.fromEmail),
            from_name=public.fromName,
            welcome_email_enabled=public.welcomeEmailEnabled,
            admin_action_emails_enabled=public.adminActionEmailsEnabled,
            job_alert_emails_enabled=public.jobAlertEmailsEnabled,
        )

    def _job_url(self, metadata: Dict[str, Any]) -> str | None:
        raw = metadata.get("jobUrl")
        if isinstance(raw, str) and raw.strip():
            return raw.strip()
        slug = str(metadata.get("slug") or "").strip()
        if not slug:
            return None
        return f"https://cvoptimizer.com/jobs/{slug}"

    def _render_html(self, notification_type: str, subject: str, message: str, metadata: Dict[str, Any]) -> str:
        copy = EMAIL_COPY.get(notification_type, {"hero_title": subject, "hero_subtitle": ""})
        template_name = "job_alert.html" if notification_type == "job_alert" else "generic.html"
        template = self._template_env.get_template(template_name)
        return template.render(
            hero_title=copy.get("hero_title") or subject,
            hero_subtitle=copy.get("hero_subtitle") or "",
            message=message,
            metadata=metadata,
            cta_url=self._job_url(metadata) if notification_type == "job_alert" else metadata.get("ctaUrl"),
            cta_label=metadata.get("ctaLabel"),
            support_email=DEFAULT_EMAIL_DELIVERY.fromEmail,
        )

    def _smtp_send(self, config: _ResolvedEmailConfig, message: EmailMessage) -> None:
        last_error: Exception | None = None
        transient_errors = (smtplib.SMTPServerDisconnected, smtplib.SMTPConnectError, smtplib.SMTPHeloError, TimeoutError, socket.timeout, OSError)
        for attempt in range(3):
            try:
                if config.smtp_encryption == "ssl":
                    with smtplib.SMTP_SSL(config.smtp_host, config.smtp_port, timeout=20) as server:
                        server.login(config.smtp_username, config.smtp_password)
                        server.send_message(message)
                else:
                    with smtplib.SMTP(config.smtp_host, config.smtp_port, timeout=20) as server:
                        server.ehlo()
                        if config.smtp_encryption == "tls":
                            server.starttls()
                            server.ehlo()
                        server.login(config.smtp_username, config.smtp_password)
                        server.send_message(message)
                return
            except smtplib.SMTPAuthenticationError as exc:
                logger.error("SMTP authentication failed: %s", exc)
                raise HTTPException(status_code=502, detail="SMTP authentication failed")
            except transient_errors as exc:
                last_error = exc
                logger.warning("Transient SMTP failure on attempt %s: %s", attempt + 1, exc)
                if attempt < 2:
                    time.sleep(2**attempt)
                    continue
                break
            except smtplib.SMTPException as exc:
                logger.error("SMTP delivery failed: %s", exc)
                raise HTTPException(status_code=502, detail="SMTP delivery failed")

        logger.error("SMTP connection failed after retries: %s", last_error)
        raise HTTPException(status_code=502, detail="SMTP connection failed")

    def send_email(self, *, to_email: str, subject: str, message: str, notification_type: str, metadata: Dict[str, Any] | None = None) -> None:
        if notification_type not in EMAIL_COPY or notification_type == "job_alert":
            raise HTTPException(status_code=400, detail="Marketing must use the consent-checked delivery service")
        config = self._resolved_config()
        metadata = metadata or {}
        email_message = EmailMessage()
        email_message["Subject"] = subject
        email_message["From"] = formataddr((config.from_name, config.from_email))
        email_message["To"] = to_email
        email_message.set_content(message)
        email_message.add_alternative(self._render_html(notification_type, subject, message, metadata), subtype="html")
        self._smtp_send(config, email_message)

    def send_test_email(self, to_email: str) -> QueuedEnvelope:
        subject = "CVOPTIMIZER SMTP test"
        body = "This is a test email from CVOPTIMIZER. SMTP delivery is configured and working."
        self.send_email(
            to_email=to_email,
            subject=subject,
            message=body,
            notification_type="email_verification",
            metadata={"ctaLabel": "Open CVOPTIMIZER", "ctaUrl": "https://cvoptimizer.com"},
        )
        return QueuedEnvelope(data=QueuedData(queued=True))

    def _is_type_enabled(self, notification_type: str, settings: EmailDeliverySettingsData) -> bool:
        if notification_type == "signup_welcome":
            return settings.welcomeEmailEnabled
        if notification_type == "job_alert":
            return settings.jobAlertEmailsEnabled
        return settings.adminActionEmailsEnabled

    def dispatch_notification(self, req: NotificationDispatchRequest) -> NotificationDispatchEnvelope:
        if not req.preferences.emailEnabled:
            return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
        if req.type == "job_alert" and not req.preferences.jobAlertsEnabled:
            return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
        public_settings = self._load_public_settings()
        if not self._is_type_enabled(req.type, public_settings):
            return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))

        if req.type == "job_alert":
            # Legacy job-alert preferences are not proof of confirmed marketing consent.
            from app.services.marketing_service import MarketingService, digest
            try:
                delivery = MarketingService().queue_campaign(
                    req.userId, digest(f"job-alert:{req.title}:{req.message}:{self._job_url(req.metadata or {})}"),
                    req.title, req.message + "\n\n" + (self._job_url(req.metadata or {}) or ""),
                )
            except HTTPException as exc:
                if exc.status_code == 409:
                    return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=False, skipped=True))
                raise
            return NotificationDispatchEnvelope(data=NotificationDispatchData(
                queued=delivery["state"] in {"queued", "retry", "sending", "sent"}, skipped=delivery["state"] == "cancelled"))

        self.send_email(
            to_email=str(req.email),
            subject=req.title,
            message=req.message,
            notification_type=req.type,
            metadata=req.metadata,
        )
        return NotificationDispatchEnvelope(data=NotificationDispatchData(queued=True, skipped=False))

    def notify_user(
        self,
        *,
        user_id: str,
        email: str | None,
        notification_type: str,
        title: str,
        message: str,
        metadata: Dict[str, Any] | None = None,
        fail_silently: bool = False,
    ) -> bool:
        resolved_email = safe_email(email)
        if not user_id or not resolved_email:
            return False

        preferences_raw = (self._users.document(user_id).get().to_dict() or {}).get("notificationPreferences") or {}
        preferences = NotificationPreferencesPayload(
            emailEnabled=bool(preferences_raw.get("emailEnabled", True)),
            pushEnabled=bool(preferences_raw.get("pushEnabled", False)),
            jobAlertsEnabled=bool(preferences_raw.get("jobAlertsEnabled", False)),
        )
        req = NotificationDispatchRequest(
            userId=user_id,
            email=resolved_email,
            type=notification_type,
            title=title,
            message=message,
            preferences=preferences,
            metadata=metadata or {},
        )
        try:
            result = self.dispatch_notification(req)
            return result.data.queued and not result.data.skipped
        except Exception as exc:
            logger.error("Notification delivery failed for user %s, type %s: %s", user_id, notification_type, exc)
            if fail_silently:
                return False
            if isinstance(exc, HTTPException):
                raise
            raise HTTPException(status_code=502, detail="Notification delivery failed")

    def send_job_alerts(self, req: AdminJobAlertRequest) -> int:
        public_settings = self._load_public_settings()
        if not public_settings.jobAlertEmailsEnabled:
            return 0

        queued = 0
        for snapshot in self._users.where("active", "==", True).stream():
            payload = snapshot.to_dict() or {}
            email = safe_email(payload.get("email"))
            if not email:
                continue

            prefs = payload.get("notificationPreferences") or {}
            if prefs.get("emailEnabled") is not True or prefs.get("jobAlertsEnabled") is not True:
                continue

            dispatch = NotificationDispatchRequest(
                userId=snapshot.id,
                email=email,
                type="job_alert",
                title=f"New job alert: {req.title}",
                message=f"{req.company} posted a new {req.title} role in {req.location}.",
                preferences=NotificationPreferencesPayload(
                    emailEnabled=True,
                    pushEnabled=bool(prefs.get("pushEnabled", False)),
                    jobAlertsEnabled=True,
                ),
                metadata=req.model_dump(),
            )
            result = self.dispatch_notification(dispatch)
            if result.data.queued and not result.data.skipped:
                queued += 1
        return queued
