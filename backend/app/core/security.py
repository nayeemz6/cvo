from __future__ import annotations
import time
from collections import defaultdict, deque
from fastapi import Header, HTTPException, Request
from firebase_admin import auth
from app.core.config import get_settings
from app.core.firebase import get_firestore, init_firebase


_buckets: dict[str, deque[float]] = defaultdict(deque)


def rate_limit(request: Request) -> None:
    settings = get_settings()
    limit = settings.rate_limit_per_minute
    now = time.time()
    window = 60.0
    key = request.client.host if request.client else "unknown"
    bucket = _buckets[key]

    while bucket and now - bucket[0] > window:
        bucket.popleft()

    if len(bucket) >= limit:
        raise HTTPException(status_code=429, detail="Rate limit exceeded")

    bucket.append(now)


def verify_token(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
    access_token: str | None = None,
) -> dict:
    settings = get_settings()
    if settings.auth_disabled:
        request.state.user = {"uid": settings.auth_test_user_id}
        return request.state.user

    token = authorization.strip() if authorization else (access_token or "").strip()

    if not token:
        raise HTTPException(status_code=401, detail="Missing Authorization token")

    if token.lower().startswith("bearer "):
        token = token.split(" ", 1)[1].strip()

    try:
        init_firebase()
        decoded = auth.verify_id_token(token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    profile = get_firestore().collection("users").document(decoded["uid"]).get().to_dict() or {}
    if profile.get("active") is False:
        raise HTTPException(status_code=403, detail="Your account is suspended. Please contact support.")
    request.state.user = decoded
    return decoded
