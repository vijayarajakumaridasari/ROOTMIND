"""Hindsight Cloud / SDK wrapper for retain, recall, reflect, and bank inspection."""

from datetime import datetime
from typing import Any

from fastapi import status
from hindsight_client import Hindsight

from app.core.config import Settings
from app.models.analysis import IncidentAnalysis
from app.models.incident import Incident
from app.schemas.memory import (
    MemoryBankOverviewResponse,
    MemoryRecallResponse,
    MemorySyncStatus,
    RecalledMemoryItem,
    ReflectInsightResponse,
    RetainedMemoryItem,
)


class HindsightNotConfiguredError(Exception):
    """Raised when Hindsight credentials or endpoint URL are not configured."""


class HindsightUpstreamError(Exception):
    """Raised when Hindsight Cloud returns an authentication, timeout, or API error."""

    def __init__(self, message: str, status_code: int = status.HTTP_502_BAD_GATEWAY) -> None:
        super().__init__(message)
        self.status_code = status_code


def _open_client(settings: Settings, injected_client: Any | None = None) -> tuple[Any, bool]:
    """Return (client, should_close). Injected test clients are never closed here."""
    if injected_client is not None:
        return injected_client, False

    if not settings.hindsight_configured:
        raise HindsightNotConfiguredError(
            "HINDSIGHT_API_KEY is not configured in backend/.env for Hindsight Cloud."
        )

    client = Hindsight(
        base_url=settings.effective_hindsight_base_url,
        api_key=settings.hindsight_api_key,
        timeout=settings.hindsight_timeout_seconds,
    )
    return client, True


def _close_quietly(client: Any, should_close: bool) -> None:
    if should_close and hasattr(client, "close"):
        try:
            client.close()
        except Exception:
            pass


def _map_upstream_error(exc: Exception, operation: str) -> HindsightUpstreamError:
    raw = str(exc).lower()
    if "401" in raw or "unauthorized" in raw or "forbidden" in raw or "403" in raw:
        return HindsightUpstreamError(
            f"Hindsight Cloud authentication failed during {operation}. Verify HINDSIGHT_API_KEY in backend/.env.",
            status_code=status.HTTP_502_BAD_GATEWAY,
        )
    if "timeout" in raw or "timed out" in raw:
        return HindsightUpstreamError(
            f"Hindsight Cloud request timed out during {operation}.",
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
        )
    if "429" in raw or "rate limit" in raw:
        return HindsightUpstreamError(
            f"Hindsight Cloud rate limit exceeded during {operation}.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )
    return HindsightUpstreamError(
        f"Hindsight Cloud request failed during {operation}.",
        status_code=status.HTTP_502_BAD_GATEWAY,
    )


def _format_timestamp(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


def _safe_scores(raw_scores: Any) -> dict[str, float] | None:
    if not isinstance(raw_scores, dict):
        return None
    parsed: dict[str, float] = {}
    for key, val in raw_scores.items():
        if isinstance(val, (int, float)):
            parsed[str(key)] = round(float(val), 4)
    return parsed or None


def ensure_bank(settings: Settings, client: Any | None = None) -> None:
    """Create or verify the dedicated ROOTMIND Hindsight memory bank."""
    hs, should_close = _open_client(settings, client)
    try:
        hs.create_bank(
            bank_id=settings.hindsight_bank_id,
            name="ROOTMIND Incident Memory",
            mission=(
                "Persist verified software incident reports, root-cause hypotheses, "
                "and confirmed resolution outcomes (both succeeded and failed) so "
                "future triage improves over time."
            ),
        )
    except Exception as exc:
        raise _map_upstream_error(exc, "create_bank") from exc
    finally:
        _close_quietly(hs, should_close)


def retain_incident(
    incident: Incident,
    settings: Settings,
    client: Any | None = None,
) -> MemorySyncStatus:
    """Retain verified incident facts in Hindsight without blocking SQLite storage."""
    bank_id = settings.hindsight_bank_id
    try:
        hs, should_close = _open_client(settings, client)
    except HindsightNotConfiguredError as exc:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_incident",
            error=str(exc),
        )

    try:
        content = (
            f"Verified Incident [{incident.id}] on service '{incident.service}' "
            f"(severity: {incident.severity}, status: {incident.status}): "
            f"{incident.title}. Error telemetry: {incident.description}"
        )
        hs.retain(
            bank_id=bank_id,
            content=content,
            timestamp=incident.created_at,
            context="incident_intake",
            document_id=f"incident-{incident.id}",
            metadata={
                "incident_id": str(incident.id),
                "service": incident.service,
                "severity": incident.severity,
                "record_kind": "incident_fact",
            },
            tags=[
                f"service:{incident.service}",
                f"severity:{incident.severity}",
                "incident_fact",
            ],
        )
        return MemorySyncStatus(synced=True, bank_id=bank_id, operation="retain_incident")
    except Exception as exc:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_incident",
            error=str(_map_upstream_error(exc, "retain_incident")),
        )
    finally:
        _close_quietly(hs, should_close)


def retain_analysis(
    incident: Incident,
    analysis: IncidentAnalysis,
    settings: Settings,
    client: Any | None = None,
) -> MemorySyncStatus:
    """Retain Groq root-cause hypotheses and recommended fixes tagged as unverified AI analysis."""
    bank_id = settings.hindsight_bank_id
    try:
        hs, should_close = _open_client(settings, client)
    except HindsightNotConfiguredError as exc:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_analysis",
            error=str(exc),
        )

    try:
        hypotheses_text = "; ".join(
            f"{item.get('affected_component')}: {item.get('hypothesis')} ({item.get('likelihood')} likelihood)"
            for item in analysis.root_cause_hypotheses
        )
        remediations_text = "; ".join(
            str(step.get("step_title", ""))
            for step in analysis.recommended_remediations
        )
        content = (
            f"Groq AI Hypothesis (unverified) for Incident [{incident.id}] on service "
            f"'{incident.service}' ({incident.title}) using {analysis.model_name} "
            f"[{analysis.analysis_mode}, confidence={analysis.confidence_level}]: "
            f"Hypotheses: {hypotheses_text}. "
            f"Recommended read-only steps: {remediations_text}."
        )
        hs.retain(
            bank_id=bank_id,
            content=content,
            timestamp=analysis.created_at,
            context="groq_analysis",
            document_id=f"analysis-{analysis.id}",
            metadata={
                "incident_id": str(incident.id),
                "analysis_id": str(analysis.id),
                "service": incident.service,
                "analysis_mode": analysis.analysis_mode,
                "model_name": analysis.model_name,
                "record_kind": "ai_hypothesis",
            },
            tags=[
                f"service:{incident.service}",
                "ai_hypothesis",
                analysis.analysis_mode,
            ],
        )
        return MemorySyncStatus(synced=True, bank_id=bank_id, operation="retain_analysis")
    except Exception as exc:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_analysis",
            error=str(_map_upstream_error(exc, "retain_analysis")),
        )
    finally:
        _close_quietly(hs, should_close)


def retain_outcome(
    incident: Incident,
    settings: Settings,
    client: Any | None = None,
) -> MemorySyncStatus:
    """Retain actual resolution outcome (succeeded, partially_worked, failed) in Hindsight."""
    bank_id = settings.hindsight_bank_id
    if not incident.outcome:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_outcome",
            error="Incident has no recorded resolution outcome to retain.",
        )

    try:
        hs, should_close = _open_client(settings, client)
    except HindsightNotConfiguredError as exc:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_outcome",
            error=str(exc),
        )

    try:
        outcome_label = incident.outcome.upper()
        notes_part = f" Verification notes: {incident.outcome_notes}." if incident.outcome_notes else ""
        content = (
            f"Verified Resolution Outcome for Incident [{incident.id}] on service "
            f"'{incident.service}' ({incident.title}): Outcome={outcome_label}, "
            f"Status={incident.status}.{notes_part} "
            f"Original error: {incident.description[:400]}"
        )
        hs.retain(
            bank_id=bank_id,
            content=content,
            timestamp=incident.outcome_updated_at or incident.updated_at,
            context="resolution_outcome",
            document_id=f"outcome-{incident.id}",
            metadata={
                "incident_id": str(incident.id),
                "service": incident.service,
                "outcome": str(incident.outcome),
                "status": incident.status,
                "record_kind": "resolution_outcome",
            },
            tags=[
                f"service:{incident.service}",
                "resolution_outcome",
                f"outcome:{incident.outcome}",
            ],
        )
        return MemorySyncStatus(synced=True, bank_id=bank_id, operation="retain_outcome")
    except Exception as exc:
        return MemorySyncStatus(
            synced=False,
            bank_id=bank_id,
            operation="retain_outcome",
            error=str(_map_upstream_error(exc, "retain_outcome")),
        )
    finally:
        _close_quietly(hs, should_close)


def recall_for_query(
    query: str,
    settings: Settings,
    limit: int = 6,
    tags: list[str] | None = None,
    client: Any | None = None,
) -> MemoryRecallResponse:
    """Search Hindsight using TEMPR semantic/keyword/graph/temporal recall."""
    hs, should_close = _open_client(settings, client)
    try:
        response = hs.recall(
            bank_id=settings.hindsight_bank_id,
            query=query,
            budget="mid",
            max_tokens=2048,
            tags=tags,
        )
        raw_results = getattr(response, "results", None) or []
        mapped: list[RecalledMemoryItem] = []
        for item in raw_results[:limit]:
            mapped.append(
                RecalledMemoryItem(
                    id=str(getattr(item, "id", "")),
                    text=str(getattr(item, "text", "")),
                    memory_type=str(getattr(item, "type", "experience") or "experience"),
                    context=getattr(item, "context", None),
                    tags=list(getattr(item, "tags", None) or []),
                    metadata=dict(getattr(item, "metadata", None) or {}),
                    scores=_safe_scores(getattr(item, "scores", None)),
                    occurred_at=_format_timestamp(
                        getattr(item, "occurred_start", None)
                        or getattr(item, "mentioned_at", None)
                    ),
                    proof_count=getattr(item, "proof_count", None),
                )
            )
        return MemoryRecallResponse(
            bank_id=settings.hindsight_bank_id,
            query=query,
            total_returned=len(mapped),
            results=mapped,
        )
    except Exception as exc:
        raise _map_upstream_error(exc, "recall") from exc
    finally:
        _close_quietly(hs, should_close)


def recall_for_incident(
    incident: Incident,
    settings: Settings,
    limit: int = 6,
    client: Any | None = None,
) -> MemoryRecallResponse:
    """Recall relevant historical incidents and outcomes for a specific incident."""
    query = (
        f"Past incidents, root causes, and succeeded or failed fixes for service "
        f"{incident.service} ({incident.severity}): {incident.title}. "
        f"{incident.description[:500]}"
    )
    return recall_for_query(
        query=query,
        settings=settings,
        limit=limit,
        client=client,
    )


def reflect_patterns(
    query: str,
    settings: Settings,
    context: str | None = None,
    client: Any | None = None,
) -> ReflectInsightResponse:
    """Synthesize cross-incident insights via Hindsight Reflect without inventing facts."""
    hs, should_close = _open_client(settings, client)
    try:
        response = hs.reflect(
            bank_id=settings.hindsight_bank_id,
            query=query,
            budget="low",
            context=context,
            include_facts=True,
        )
        text = str(getattr(response, "text", "") or "").strip()
        based_on = getattr(response, "based_on", None) or {}
        if isinstance(based_on, dict):
            based_on_count = sum(len(v) for v in based_on.values() if isinstance(v, list))
        elif isinstance(based_on, list):
            based_on_count = len(based_on)
        else:
            based_on_count = 0

        if not text:
            text = "No accumulated patterns are available in Hindsight yet."

        return ReflectInsightResponse(
            bank_id=settings.hindsight_bank_id,
            query=query,
            insight_text=text,
            is_verified_fact=False,
            based_on_count=based_on_count,
        )
    except Exception as exc:
        raise _map_upstream_error(exc, "reflect") from exc
    finally:
        _close_quietly(hs, should_close)


def list_bank_overview(
    settings: Settings,
    limit: int = 50,
    client: Any | None = None,
) -> MemoryBankOverviewResponse:
    """List retained memories and mental model count in the ROOTMIND bank."""
    hs, should_close = _open_client(settings, client)
    try:
        listed = hs.list_memories(bank_id=settings.hindsight_bank_id, limit=limit)
        raw_items = getattr(listed, "items", None) or []
        total = int(getattr(listed, "total", len(raw_items)) or len(raw_items))

        mental_models_count = 0
        try:
            models_resp = hs.list_mental_models(
                bank_id=settings.hindsight_bank_id,
                detail="basic",
            )
            mm_items = getattr(models_resp, "items", None)
            if isinstance(mm_items, list):
                mental_models_count = len(mm_items)
            elif isinstance(models_resp, list):
                mental_models_count = len(models_resp)
        except Exception:
            mental_models_count = 0

        memories: list[RetainedMemoryItem] = []
        for item in raw_items:
            memories.append(
                RetainedMemoryItem(
                    id=str(getattr(item, "id", "")),
                    text=str(getattr(item, "text", "")),
                    fact_type=getattr(item, "fact_type", None),
                    context=getattr(item, "context", None),
                    tags=list(getattr(item, "tags", None) or []),
                    metadata=dict(getattr(item, "metadata", None) or {}),
                    occurred_at=_format_timestamp(
                        getattr(item, "occurred_start", None)
                        or getattr(item, "mentioned_at", None)
                        or getattr(item, "var_date", None)
                    ),
                    document_id=getattr(item, "document_id", None),
                )
            )

        return MemoryBankOverviewResponse(
            bank_id=settings.hindsight_bank_id,
            base_url=settings.effective_hindsight_base_url,
            total_memories=total,
            memories=memories,
            mental_models_count=mental_models_count,
        )
    except Exception as exc:
        raise _map_upstream_error(exc, "list_memories") from exc
    finally:
        _close_quietly(hs, should_close)

