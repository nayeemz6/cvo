from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes_cv import router as cv_router
from app.api.routes_cover_letter import router as cover_router
from app.api.routes_build_cv import router as build_cv_router
from app.api.routes_shop import router as shop_router
from app.api.routes_wallet import router as wallet_router
from app.api.routes_admin_shop import router as admin_shop_router
from app.api.routes_admin_email import router as admin_email_router
from app.api.routes_account import router as account_router
from app.api.routes_notifications import router as notifications_router
from app.api.routes_premium import router as premium_router
from app.api.routes_app_meta import router as app_meta_router
from app.api.routes_tool_usage import router as tool_usage_router
from app.api.routes_marketing import router as marketing_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="CVOPTIMIZER API", version="1.0.0")

    allow_all_origins = settings.cors_allow_origins.strip() == "*"
    allow_origins = (
        ["*"]
        if allow_all_origins
        else [origin.strip() for origin in settings.cors_allow_origins.split(",") if origin.strip()]
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allow_origins or ["*"],
        # Wildcard origins and credentials do not work together reliably in browsers.
        allow_credentials=not allow_all_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(cv_router, prefix="/api/cv", tags=["cv"])
    app.include_router(cover_router, prefix="/api/cover-letter", tags=["cover-letter"])
    app.include_router(build_cv_router, prefix="/api/build-cv", tags=["build-cv"])
    app.include_router(shop_router, prefix="/api/shop", tags=["shop"])
    app.include_router(wallet_router, prefix="/api/wallet", tags=["wallet"])
    app.include_router(account_router, prefix="/api/account", tags=["account"])
    app.include_router(admin_shop_router, prefix="/api/admin", tags=["admin"])
    app.include_router(admin_email_router, prefix="/api/admin", tags=["admin"])
    app.include_router(notifications_router, prefix="/api/notifications", tags=["notifications"])
    app.include_router(premium_router, prefix="/api/premium", tags=["premium"])
    app.include_router(app_meta_router, prefix="/api/app", tags=["app"])
    app.include_router(tool_usage_router, prefix="/api/tool-usage", tags=["tool-usage"])
    app.include_router(marketing_router, prefix="/api/marketing", tags=["marketing"])

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok", "service": "cvoptimizer", "env": settings.environment}

    return app


app = create_app()
