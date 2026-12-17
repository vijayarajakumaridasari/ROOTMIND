"""FastAPI application entrypoint for ROOTMIND."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import os

import anyio
from fastapi import Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.incidents import router as incidents_router
from app.api.memory import router as memory_router
from app.core.config import Settings, get_settings
from app.core.database import check_db_health, get_db, init_db
from app.services import hindsight_service

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize persistent database tables and verify Hindsight bank at startup."""
    init_db()
    if settings.hindsight_configured and not os.getenv("PYTEST_CURRENT_TEST"):
        try:
            await anyio.to_thread.run_sync(hindsight_service.ensure_bank, settings)
        except Exception:
            pass
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="ROOTMIND – Self-Learning AI Incident Response Agent backend",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(incidents_router)
app.include_router(memory_router)


@app.get("/", tags=["root"])
async def read_root() -> dict[str, str]:
    """Return basic service metadata."""
    return {
        "name": settings.app_name,
        "version": settings.app_version,
        "status": "running",
    }


@app.get("/health", tags=["health"])
def health_check(
    db: Session = Depends(get_db),
    runtime_settings: Settings = Depends(get_settings),
) -> JSONResponse:
    """Return service, database, Groq AI, and Hindsight memory configuration status."""
    db_ok, db_error = check_db_health(db)
    payload: dict[str, object] = {
        "status": "ok" if db_ok else "degraded",
        "environment": runtime_settings.app_env,
        "database_backend": runtime_settings.database_backend,
        "database_status": "connected" if db_ok else "error",
        "ai_provider": "groq",
        "ai_configured": runtime_settings.groq_configured,
        "ai_model": runtime_settings.groq_model,
        "memory_provider": "hindsight",
        "memory_configured": runtime_settings.hindsight_configured,
        "memory_bank_id": runtime_settings.hindsight_bank_id,
        "memory_base_url": runtime_settings.effective_hindsight_base_url,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    if db_error:
        payload["database_error"] = db_error
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload,
        )
    return JSONResponse(status_code=status.HTTP_200_OK, content=payload)
