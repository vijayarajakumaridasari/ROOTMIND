"""Persistent storage and response mapping for incident AI analyses and memory context."""

from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.analysis import IncidentAnalysis
from app.models.analysis_context import IncidentAnalysisContext
from app.models.incident import Incident
from app.schemas.analysis import (
    AIAnalysisDetails,
    ConfidenceLevel,
    GroqStructuredOutput,
    HypothesisItem,
    IncidentAnalysisResponse,
    RemediationStep,
    VerifiedIncidentFacts,
)
from app.schemas.incident import IncidentStatus, OutcomeStatus, SeverityLevel
from app.schemas.memory import RecalledMemoryItem


def save_analysis(
    db: Session,
    incident: Incident,
    output: GroqStructuredOutput,
    model_name: str,
    analysis_mode: str = "groq_stateless",
    recalled_memories: list[RecalledMemoryItem] | None = None,
    reflect_summary: str | None = None,
) -> tuple[IncidentAnalysis, IncidentAnalysisContext | None]:
    """Persist a validated Groq analysis and optional Hindsight context snapshot."""
    analysis_id = str(uuid4())
    now = datetime.now(timezone.utc)
    record = IncidentAnalysis(
        id=analysis_id,
        incident_id=incident.id,
        analysis_mode=analysis_mode,
        model_name=model_name,
        root_cause_hypotheses=[
            item.model_dump(mode="json") for item in output.root_cause_hypotheses
        ],
        supporting_evidence=list(output.supporting_evidence),
        confidence_level=output.confidence_level.value,
        confidence_rationale=output.confidence_rationale,
        recommended_remediations=[
            step.model_dump(mode="json") for step in output.recommended_remediations
        ],
        prevention_suggestions=list(output.prevention_suggestions),
        created_at=now,
    )

    context_record: IncidentAnalysisContext | None = None
    if recalled_memories or reflect_summary:
        context_record = IncidentAnalysisContext(
            id=str(uuid4()),
            analysis_id=analysis_id,
            recalled_memories=[
                mem.model_dump(mode="json") for mem in (recalled_memories or [])
            ],
            reflect_summary=reflect_summary,
            created_at=now,
        )

    try:
        db.add(record)
        if context_record is not None:
            db.add(context_record)
        db.commit()
        db.refresh(record)
        if context_record is not None:
            db.refresh(context_record)
        return record, context_record
    except SQLAlchemyError:
        db.rollback()
        raise


def list_analyses_for_incident(
    db: Session,
    incident_id: UUID,
) -> list[tuple[IncidentAnalysis, IncidentAnalysisContext | None]]:
    """Return saved analyses and any linked Hindsight context ordered newest first."""
    stmt = (
        select(IncidentAnalysis)
        .where(IncidentAnalysis.incident_id == str(incident_id))
        .order_by(IncidentAnalysis.created_at.desc())
    )
    analyses = list(db.scalars(stmt).all())
    if not analyses:
        return []

    analysis_ids = [item.id for item in analyses]
    ctx_stmt = select(IncidentAnalysisContext).where(
        IncidentAnalysisContext.analysis_id.in_(analysis_ids)
    )
    contexts = {ctx.analysis_id: ctx for ctx in db.scalars(ctx_stmt).all()}
    return [(item, contexts.get(item.id)) for item in analyses]


def build_analysis_response(
    incident: Incident,
    analysis: IncidentAnalysis,
    context_record: IncidentAnalysisContext | None = None,
) -> IncidentAnalysisResponse:
    """Construct a response with verified facts strictly separated from AI hypotheses."""
    verified_facts = VerifiedIncidentFacts(
        incident_id=UUID(incident.id),
        title=incident.title,
        service=incident.service,
        severity=SeverityLevel(incident.severity),
        status=IncidentStatus(incident.status),
        description=incident.description,
        outcome=OutcomeStatus(incident.outcome) if incident.outcome else None,
        created_at=incident.created_at,
    )
    recalled_list = (
        list(context_record.recalled_memories)
        if context_record and context_record.recalled_memories
        else []
    )
    ai_analysis = AIAnalysisDetails(
        analysis_id=UUID(analysis.id),
        analysis_mode=analysis.analysis_mode,
        model_name=analysis.model_name,
        is_verified_fact=False,
        auto_execution_enabled=False,
        root_cause_hypotheses=[
            HypothesisItem.model_validate(item)
            for item in analysis.root_cause_hypotheses
        ],
        supporting_evidence=list(analysis.supporting_evidence),
        confidence_level=ConfidenceLevel(analysis.confidence_level),
        confidence_rationale=analysis.confidence_rationale,
        recommended_remediations=[
            RemediationStep.model_validate(step)
            for step in analysis.recommended_remediations
        ],
        prevention_suggestions=list(analysis.prevention_suggestions),
        recalled_memories_count=len(recalled_list),
        recalled_memories=recalled_list,
        reflect_summary=context_record.reflect_summary if context_record else None,
        created_at=analysis.created_at,
    )
    return IncidentAnalysisResponse(
        verified_facts=verified_facts,
        ai_analysis=ai_analysis,
    )
