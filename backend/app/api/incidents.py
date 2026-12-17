"""Incident ingestion, retrieval, outcome, Groq analysis, and Hindsight memory endpoints."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_groq_client_override, get_hindsight_client_override
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.analysis import IncidentAnalysisResponse
from app.schemas.incident import (
    IncidentCreate,
    IncidentOutcomeUpdate,
    IncidentResponse,
)
from app.schemas.memory import (
    MemoryComparisonDiff,
    MemoryComparisonResponse,
    MemoryRecallResponse,
    RecalledMemoryItem,
    ReflectInsightResponse,
)
from app.services import (
    analysis_service,
    groq_service,
    hindsight_service,
    incident_service,
)
from app.services.groq_service import GroqNotConfiguredError, GroqUpstreamError
from app.services.hindsight_service import (
    HindsightNotConfiguredError,
    HindsightUpstreamError,
)

router = APIRouter(prefix="/incidents", tags=["incidents"])


def _require_incident(db: Session, incident_id: UUID):
    try:
        incident = incident_service.get_incident(db, incident_id)
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch incident from persistent storage.",
        ) from exc

    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident {incident_id} not found.",
        )
    return incident


@router.get("", response_model=list[IncidentResponse])
def list_incidents(
    limit: int = Query(default=100, ge=1, le=500, description="Max incidents to return"),
    offset: int = Query(default=0, ge=0, description="Number of incidents to skip"),
    db: Session = Depends(get_db),
) -> list[IncidentResponse]:
    """Retrieve persisted incidents ordered newest first."""
    try:
        records = incident_service.list_incidents(db, limit=limit, offset=offset)
        return [IncidentResponse.model_validate(item) for item in records]
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to retrieve incidents from persistent storage.",
        ) from exc


@router.get("/{incident_id}", response_model=IncidentResponse)
def get_incident(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Retrieve a single persisted incident by ID."""
    record = _require_incident(db, incident_id)
    return IncidentResponse.model_validate(record)


@router.post("", response_model=IncidentResponse, status_code=status.HTTP_201_CREATED)
def create_incident(
    payload: IncidentCreate,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> IncidentResponse:
    """Persist a verified incident in SQLite and retain it in Hindsight Cloud."""
    try:
        record = incident_service.create_incident(db, payload)
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save incident to persistent storage.",
        ) from exc

    response = IncidentResponse.model_validate(record)
    sync_status = hindsight_service.retain_incident(
        incident=record,
        settings=settings,
        client=hindsight_client,
    )
    response.memory_sync = sync_status.model_dump(mode="json")
    return response


@router.patch("/{incident_id}/outcome", response_model=IncidentResponse)
def update_incident_outcome(
    incident_id: UUID,
    payload: IncidentOutcomeUpdate,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> IncidentResponse:
    """Record a verified fix outcome in SQLite and retain it in Hindsight Cloud."""
    try:
        record = incident_service.update_incident_outcome(db, incident_id, payload)
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update incident outcome in persistent storage.",
        ) from exc

    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident {incident_id} not found.",
        )

    response = IncidentResponse.model_validate(record)
    sync_status = hindsight_service.retain_outcome(
        incident=record,
        settings=settings,
        client=hindsight_client,
    )
    response.memory_sync = sync_status.model_dump(mode="json")
    return response


@router.get("/{incident_id}/memories", response_model=MemoryRecallResponse)
def get_incident_memories(
    incident_id: UUID,
    limit: int = Query(default=6, ge=1, le=20),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> MemoryRecallResponse:
    """Recall relevant historical incidents from Hindsight for the given incident."""
    incident = _require_incident(db, incident_id)
    try:
        return hindsight_service.recall_for_incident(
            incident=incident,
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


@router.post(
    "/{incident_id}/analyze",
    response_model=IncidentAnalysisResponse,
    status_code=status.HTTP_201_CREATED,
)
def analyze_incident(
    incident_id: UUID,
    memory_enabled: bool | None = Query(
        default=None,
        description="Enable Hindsight recall before Groq analysis (defaults to enabled when Hindsight is configured).",
    ),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    groq_client: Any | None = Depends(get_groq_client_override),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> IncidentAnalysisResponse:
    """Analyze a persisted incident with Groq AI, optionally augmented with Hindsight memory."""
    incident = _require_incident(db, incident_id)

    use_memory = (
        memory_enabled
        if memory_enabled is not None
        else (settings.hindsight_configured or hindsight_client is not None)
    )

    recalled_items: list[RecalledMemoryItem] = []
    reflect_summary: str | None = None
    analysis_mode = "groq_stateless"

    if use_memory:
        try:
            recall_resp = hindsight_service.recall_for_incident(
                incident=incident,
                settings=settings,
                limit=6,
                client=hindsight_client,
            )
            recalled_items = recall_resp.results
            analysis_mode = "hindsight_augmented"
            if recalled_items:
                try:
                    reflect_resp = hindsight_service.reflect_patterns(
                        query=(
                            f"Summarize recurring root causes and which fixes succeeded or failed "
                            f"for service {incident.service} related to: {incident.title}"
                        ),
                        settings=settings,
                        client=hindsight_client,
                    )
                    reflect_summary = reflect_resp.insight_text
                except HindsightUpstreamError:
                    reflect_summary = None
        except HindsightNotConfiguredError as exc:
            if memory_enabled is True:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=str(exc),
                ) from exc
        except HindsightUpstreamError as exc:
            if memory_enabled is True:
                raise HTTPException(
                    status_code=exc.status_code,
                    detail=str(exc),
                ) from exc

    try:
        ai_output, used_model = groq_service.analyze_incident_with_groq(
            incident=incident,
            settings=settings,
            client=groq_client,
            recalled_memories=recalled_items if use_memory else None,
            reflect_summary=reflect_summary if use_memory else None,
        )
    except GroqNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GroqUpstreamError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc),
        ) from exc

    try:
        saved, context_record = analysis_service.save_analysis(
            db=db,
            incident=incident,
            output=ai_output,
            model_name=used_model,
            analysis_mode=analysis_mode,
            recalled_memories=recalled_items if use_memory else None,
            reflect_summary=reflect_summary if use_memory else None,
        )
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Groq analysis completed, but saving to persistent storage failed.",
        ) from exc

    if use_memory:
        hindsight_service.retain_analysis(
            incident=incident,
            analysis=saved,
            settings=settings,
            client=hindsight_client,
        )

    return analysis_service.build_analysis_response(incident, saved, context_record)


@router.post("/{incident_id}/compare", response_model=MemoryComparisonResponse)
def compare_memory_off_vs_on(
    incident_id: UUID,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    groq_client: Any | None = Depends(get_groq_client_override),
    hindsight_client: Any | None = Depends(get_hindsight_client_override),
) -> MemoryComparisonResponse:
    """Run Memory OFF (stateless Groq) vs Memory ON (Hindsight + Groq) side by side."""
    incident = _require_incident(db, incident_id)

    try:
        recall_resp = hindsight_service.recall_for_incident(
            incident=incident,
            settings=settings,
            limit=6,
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

    reflect_insight: ReflectInsightResponse | None = None
    if recall_resp.results:
        try:
            reflect_insight = hindsight_service.reflect_patterns(
                query=(
                    f"What root causes and succeeded or failed remediations are recorded "
                    f"for service {incident.service} regarding: {incident.title}?"
                ),
                settings=settings,
                client=hindsight_client,
            )
        except HindsightUpstreamError:
            reflect_insight = None

    try:
        off_output, off_model = groq_service.analyze_incident_with_groq(
            incident=incident,
            settings=settings,
            client=groq_client,
            recalled_memories=None,
            reflect_summary=None,
        )
        on_output, on_model = groq_service.analyze_incident_with_groq(
            incident=incident,
            settings=settings,
            client=groq_client,
            recalled_memories=recall_resp.results,
            reflect_summary=reflect_insight.insight_text if reflect_insight else None,
        )
    except GroqNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GroqUpstreamError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc),
        ) from exc

    try:
        off_saved, off_ctx = analysis_service.save_analysis(
            db=db,
            incident=incident,
            output=off_output,
            model_name=off_model,
            analysis_mode="groq_stateless",
        )
        on_saved, on_ctx = analysis_service.save_analysis(
            db=db,
            incident=incident,
            output=on_output,
            model_name=on_model,
            analysis_mode="hindsight_augmented",
            recalled_memories=recall_resp.results,
            reflect_summary=reflect_insight.insight_text if reflect_insight else None,
        )
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Comparison completed, but persisting results failed.",
        ) from exc

    off_response = analysis_service.build_analysis_response(incident, off_saved, off_ctx)
    on_response = analysis_service.build_analysis_response(incident, on_saved, on_ctx)

    recalled_count = len(recall_resp.results)
    comparison_note = (
        f"Memory ON injected {recalled_count} recalled Hindsight memory item(s) into Groq."
        if recalled_count > 0
        else "Hindsight bank returned 0 matching historical memories for this query yet, so both runs relied primarily on current incident telemetry."
    )

    diff = MemoryComparisonDiff(
        memories_retrieved_count=recalled_count,
        memory_off_model=off_model,
        memory_on_model=on_model,
        memory_off_hypotheses_count=len(off_output.root_cause_hypotheses),
        memory_on_hypotheses_count=len(on_output.root_cause_hypotheses),
        memory_off_remediations_count=len(off_output.recommended_remediations),
        memory_on_remediations_count=len(on_output.recommended_remediations),
        recalled_memory_ids=[item.id for item in recall_resp.results],
        comparison_note=comparison_note,
    )

    return MemoryComparisonResponse(
        incident_id=UUID(incident.id),
        memory_off=off_response,
        memory_on=on_response,
        recalled_memories=recall_resp.results,
        reflect_insight=reflect_insight,
        diff=diff,
    )


@router.get("/{incident_id}/analyses", response_model=list[IncidentAnalysisResponse])
def list_incident_analyses(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> list[IncidentAnalysisResponse]:
    """Retrieve persisted AI analyses for an incident ordered newest first."""
    incident = _require_incident(db, incident_id)
    try:
        analyses = analysis_service.list_analyses_for_incident(db, incident_id)
        return [
            analysis_service.build_analysis_response(incident, item, ctx)
            for item, ctx in analyses
        ]
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to retrieve saved analyses.",
        ) from exc
