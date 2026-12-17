"""SQLAlchemy ORM model for persisted Groq AI incident analyses."""

from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class IncidentAnalysis(Base):
    """Persisted AI root-cause analysis linked to a verified incident."""

    __tablename__ = "incident_analyses"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid4()),
    )
    incident_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("incidents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    analysis_mode: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="groq_stateless",
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False)
    root_cause_hypotheses: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON,
        nullable=False,
    )
    supporting_evidence: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
    )
    confidence_level: Mapped[str] = mapped_column(String(20), nullable=False)
    confidence_rationale: Mapped[str] = mapped_column(Text, nullable=False)
    recommended_remediations: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON,
        nullable=False,
    )
    prevention_suggestions: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        index=True,
    )

