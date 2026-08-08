from __future__ import annotations
from functools import lru_cache
from typing import Optional
import firebase_admin
from firebase_admin import credentials, firestore
from app.core.config import get_settings


@lru_cache
def init_firebase() -> None:
    settings = get_settings()
    if firebase_admin._apps:
        return
    if settings.firebase_credentials_path:
        cred = credentials.Certificate(settings.firebase_credentials_path)
        firebase_admin.initialize_app(cred, {
            "projectId": settings.firebase_project_id,
        })
    else:
        firebase_admin.initialize_app(options={"projectId": settings.firebase_project_id})


@lru_cache
def get_firestore():
    init_firebase()
    return firestore.client()
