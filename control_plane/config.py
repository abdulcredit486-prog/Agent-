from __future__ import annotations

import os
from dataclasses import dataclass


def _split_origins(raw: str) -> list[str]:
    return [part.strip() for part in raw.split(",") if part.strip()]


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    public_url: str
    cors_allow_origins: list[str]
    database_url: str | None
    supabase_url: str | None
    supabase_service_role_key: str | None


def load_settings() -> Settings:
    return Settings(
        host=os.getenv("CONTROL_API_HOST", "0.0.0.0"),
        port=int(os.getenv("CONTROL_API_PORT", "8080")),
        public_url=os.getenv("CONTROL_API_PUBLIC_URL", "http://localhost:8080"),
        cors_allow_origins=_split_origins(
            os.getenv(
                "CORS_ALLOW_ORIGINS",
                "http://localhost:5173,http://localhost:3000",
            )
        ),
        database_url=os.getenv("DATABASE_URL"),
        supabase_url=os.getenv("SUPABASE_URL"),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY"),
    )
