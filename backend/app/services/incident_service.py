"""Persistent database operations for incidents and resolution outcomes."""

from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.incident import Incident
from app.schemas.incident import (
    IncidentCreate,
    IncidentOutcomeUpdate,
    IncidentStatus,
    OutcomeStatus,
)


def list_incidents(db: Session, limit: int = 100, offset: int = 0) -> list[Incident]:
    """Return persisted incidents ordered from newest to oldest."""
    stmt = (
        select(Incident)
        .order_by(Incident.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def get_incident(db: Session, incident_id: UUID) -> Incident | None:
    """Fetch a single incident by UUID."""
    return db.get(Incident, str(incident_id))


def create_incident(db: Session, payload: IncidentCreate) -> Incident:
    """Persist a newly logged verified incident."""
    now = datetime.now(timezone.utc)
    record = Incident(
        id=str(uuid4()),
        title=payload.title,
        description=payload.description,
        severity=payload.severity.value,
        service=payload.service,
        status=IncidentStatus.OPEN.value,
        created_at=now,
        updated_at=now,
    )
    try:
        db.add(record)
        db.commit()
        db.refresh(record)
        return record
    except SQLAlchemyError:
        db.rollback()
        raise


def update_incident_outcome(
    db: Session,
    incident_id: UUID,
    payload: IncidentOutcomeUpdate,
) -> Incident | None:
    """Persist an engineer-reported resolution outcome and update incident status."""
    record = get_incident(db, incident_id)
    if record is None:
        return None

    now = datetime.now(timezone.utc)
    record.outcome = payload.outcome.value
    record.outcome_notes = payload.notes
    record.outcome_updated_at = now
    record.updated_at = now
    record.status = (
        IncidentStatus.RESOLVED.value
        if payload.outcome == OutcomeStatus.SUCCEEDED
        else IncidentStatus.INVESTIGATING.value
    )

    try:
        db.commit()
        db.refresh(record)
        return record
    except SQLAlchemyError:
        db.rollback()
        raise

