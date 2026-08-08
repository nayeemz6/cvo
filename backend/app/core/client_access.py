from __future__ import annotations

from urllib.parse import urlparse

from fastapi import Request

from app.core.config import get_settings


def _normalize_origin(value: str | None) -> str | None:
    if not value:
        return None
    parsed = urlparse(value.strip())
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}".lower()


def _normalize_client_platform(value: str | None) -> str | None:
    if not value:
        return None
    normalized = value.strip().lower()
    return normalized or None


def is_website_request(request: Request) -> bool:
    explicit_platform = _normalize_client_platform(request.headers.get("x-client-platform"))
    if explicit_platform == "web":
        return True

    settings = get_settings()
    configured = settings.website_point_bypass_origins or ""
    allowed_origins = {
        normalized
        for item in configured.split(",")
        for normalized in [_normalize_origin(item)]
        if normalized
    }
    if not allowed_origins:
        return False

    candidates = [
        _normalize_origin(request.headers.get("origin")),
        _normalize_origin(request.headers.get("referer")),
    ]
    return any(candidate in allowed_origins for candidate in candidates if candidate)
