from __future__ import annotations

import hmac

from fastapi import HTTPException, Request

from app.core.config import get_settings


def is_website_request(request: Request) -> bool:
    # Origin, Referer and platform headers can all be forged by native clients.
    expected = get_settings().web_proxy_secret
    supplied = request.headers.get("x-cvo-web-secret", "")
    if supplied and expected and hmac.compare_digest(supplied, expected):
        return True
    if supplied or request.headers.get("x-client-platform", "").lower() == "web":
        raise HTTPException(status_code=403, detail="Web requests must use the website API proxy.")
    return False
