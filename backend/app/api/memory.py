"""Hindsight memory bank inspection, recall, and reflect endpoints."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import get_hindsight_client_override
from app.core.config import Settings, get_settings
from app.schemas.memory import (
    MemoryBankOverviewResponse,
    MemoryRecallRequest,
    MemoryRecallResponse,
    MemoryReflectRequest,
    ReflectInsightResponse,
)
from app.services import hindsight_service
from app.services.hindsight_service import (
    HindsightNotConfiguredError,
    HindsightUpstreamError,
)

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("/overview", response_model=MemoryBankOverviewResponse)
def get_memory_overview(
    limit: int = Query(default=50, ge=1, le=200),
    settings: Settings = Depends(get_settings),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> MemoryBankOverviewResponse:
    """List retained memories in the ROOTMIND Hindsight bank."""
    try:
        return hindsight_service.list_bank_overview(
            settings=settings,
            limit=limit,
            client=hindsight_client,
        )
    except HindsightNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except HindsightUpstreamError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc),
        ) from exc


@router.post("/recall", response_model=MemoryRecallResponse)
def recall_memories(
    payload: MemoryRecallRequest,
    settings: Settings = Depends(get_settings),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> MemoryRecallResponse:
    """Run semantic/TEMPR recall across the ROOTMIND Hindsight bank."""
    try:
        return hindsight_service.recall_for_query(
            query=payload.query,
            settings=settings,
            limit=payload.limit,
            tags=payload.tags,
            client=hindsight_client,
        )
    except HindsightNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except HindsightUpstreamError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc),
        ) from exc


@router.post("/reflect", response_model=ReflectInsightResponse)
def reflect_on_memories(
    payload: MemoryReflectRequest,
    settings: Settings = Depends(get_settings),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> ReflectInsightResponse:
    """Synthesize recurring root causes and remediation patterns via Hindsight Reflect."""
    try:
        return hindsight_service.reflect_patterns(
            query=payload.query,
            settings=settings,
            context=payload.context,
            client=hindsight_client,
        )
    except HindsightNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except HindsightUpstreamError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc),
        ) from exc

