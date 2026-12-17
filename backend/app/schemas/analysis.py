"""Pydantic schemas for AI incident analysis separating facts and hypotheses."""

from datetime import datetime, timezone
from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.incident import IncidentStatus, OutcomeStatus, SeverityLevel


class ConfidenceLevel(str, Enum):
    """Confidence and likelihood levels for AI-generated diagnostics."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class HypothesisItem(BaseModel):
    """Single AI-generated root cause hypothesis (unverified)."""

    hypothesis: str = Field(..., min_length=5, max_length=1000)
    affected_component: str = Field(..., min_length=2, max_length=200)
    likelihood: ConfidenceLevel


class RemediationStep(BaseModel):
    """Read-only advisory remediation step requiring human review."""

    step_title: str = Field(..., min_length=3, max_length=200)
    rationale: str = Field(..., min_length=5, max_length=1000)
    risk_level: ConfidenceLevel
    diagnostic_command_preview: str | None = Field(default=None, max_length=500)
    read_only: bool = True


class GroqStructuredOutput(BaseModel):
    """Validated JSON payload produced by the Groq model."""

    root_cause_hypotheses: list[HypothesisItem] = Field(..., min_length=1, max_length=5)
    supporting_evidence: list[str] = Field(..., min_length=1, max_length=10)
    confidence_level: ConfidenceLevel
    confidence_rationale: str = Field(..., min_length=5, max_length=1000)
    recommended_remediations: list[RemediationStep] = Field(..., min_length=1, max_length=6)
    prevention_suggestions: list[str] = Field(..., min_length=1, max_length=6)


class VerifiedIncidentFacts(BaseModel):
    """Immutable verified telemetry sourced directly from incident storage."""

    incident_id: UUID
    title: str
    service: str
    severity: SeverityLevel
    status: IncidentStatus
    description: str
    outcome: OutcomeStatus | None = None
    created_at: datetime

    @field_validator("created_at", mode="before")
    @classmethod
    def ensure_utc_timezone(cls, value: datetime | str) -> datetime | str:
        """Attach UTC tzinfo when reading naive datetimes from SQLite."""
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class AIAnalysisDetails(BaseModel):
    """AI-generated hypotheses and advisory guidance, explicitly marked unverified."""

    analysis_id: UUID
    analysis_mode: str
    model_name: str
    is_verified_fact: bool = False
    auto_execution_enabled: bool = False
    disclaimer: str = (
        "AI-generated hypothesis based on incident logs. "
        "Unverified until confirmed by an engineer; never auto-executed."
    )
    root_cause_hypotheses: list[HypothesisItem]
    supporting_evidence: list[str]
    confidence_level: ConfidenceLevel
    confidence_rationale: str
    recommended_remediations: list[RemediationStep]
    prevention_suggestions: list[str]
    recalled_memories_count: int = 0
    recalled_memories: list[dict[str, Any]] = Field(default_factory=list)
    reflect_summary: str | None = None
    created_at: datetime

    @field_validator("created_at", mode="before")
    @classmethod
    def ensure_utc_timezone(cls, value: datetime | str) -> datetime | str:
        """Attach UTC tzinfo when reading naive datetimes from SQLite."""
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class IncidentAnalysisResponse(BaseModel):
    """Combined response strictly separating verified facts from AI hypotheses."""

    verified_facts: VerifiedIncidentFacts
    ai_analysis: AIAnalysisDetails

