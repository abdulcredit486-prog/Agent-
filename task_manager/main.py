from __future__ import annotations

import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from task_manager.database import init_db, resolve_db_path
from task_manager.repository import TaskRepository
from task_manager.routes import router as tasks_router

STATIC_DIR = Path(__file__).resolve().parent / "static"


def create_app(db_path: str | Path | None = None) -> FastAPI:
    resolved_db_path = resolve_db_path(db_path)

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        init_db(resolved_db_path)
        application.state.repository.mark_initialized()
        yield

    application = FastAPI(
        title="Mini Task Management Application",
        version="1.0.0",
        lifespan=lifespan,
    )
    application.state.db_path = resolved_db_path
    application.state.repository = TaskRepository(resolved_db_path)

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # Omit the echoed `input`: it can hold text that cannot be serialized.
        detail = [
            {"loc": list(err["loc"]), "msg": err["msg"], "type": err["type"]}
            for err in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": detail})

    @application.exception_handler(sqlite3.Error)
    async def sqlite_error_handler(
        request: Request, exc: sqlite3.Error
    ) -> JSONResponse:
        if isinstance(exc, sqlite3.OperationalError) and (
            "locked" in str(exc).lower() or "busy" in str(exc).lower()
        ):
            return JSONResponse(
                status_code=503,
                content={"detail": "Database is temporarily busy. Please try again."},
            )
        return JSONResponse(
            status_code=500,
            content={"detail": "Database error occurred."},
        )

    application.include_router(tasks_router)
    application.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @application.get("/", include_in_schema=False)
    def serve_index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    return application


app = create_app()
