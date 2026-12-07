from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from control_plane import __version__
from control_plane.config import load_settings
from control_plane.routes.stubs import router as api_router
from control_plane.schemas import LivenessResponse


def create_app() -> FastAPI:
    settings = load_settings()

    application = FastAPI(
        title="BMAD Control API",
        version=__version__,
        description=(
            "FROZEN legacy skeleton. Supabase PostgREST + Edge Functions "
            "are the real control-plane API — do not extend this app."
        ),
    )
    application.state.settings = settings

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allow_origins or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/health", response_model=LivenessResponse)
    def liveness() -> LivenessResponse:
        return LivenessResponse(status="ok")

    application.include_router(api_router)
    return application


app = create_app()
