"""Incident request and response schemas."""

from datetime import datetime, timezone
from enum import Enum
from typing import TYPE_CHECKING
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

if TYPE_CHECKING:
    from app.schemas.memory import MemorySyncStatus


class SeverityLevel(str, Enum):
    """Allowed incident severity levels."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class IncidentStatus(str, Enum):
    """Allowed incident workflow states."""

    OPEN = "open"
    INVESTIGATING = "investigating"
    RESOLVED = "resolved"


class OutcomeStatus(str, Enum):
    """Verified resolution outcome states recorded by an engineer."""

    SUCCEEDED = "succeeded"
    PARTIALLY_WORKED = "partially_worked"
    FAILED = "failed"


class IncidentCreate(BaseModel):
    """Payload for logging a new software incident."""

    title: str = Field(..., min_length=3, max_length=200, description="Short summary of the incident")
    description: str = Field(..., min_length=5, max_length=10000, description="Observed error details or log excerpt")
    severity: SeverityLevel = Field(..., description="Incident severity level")
    service: str = Field(..., min_length=2, max_length=100, description="Affected service or component name")

    model_config = ConfigDict(
        str_strip_whitespace=True,
        json_schema_extra={
            "example": {
                "title": "Checkout API returning 502 Bad Gateway",
                "description": "Upstream connection reset by peer after deployment v2.14.0",
                "severity": "high",
                "service": "checkout-api",
            }
        },
    )


class IncidentOutcomeUpdate(BaseModel):
    """Payload for updating an incident's verified resolution outcome."""

    outcome: OutcomeStatus = Field(..., description="Engineer-verified fix outcome")
    notes: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional verification notes about what worked or failed",
    )

    model_config = ConfigDict(str_strip_whitespace=True)


class IncidentResponse(BaseModel):
    """Verified incident record returned from persistent storage."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    description: str
    severity: SeverityLevel
    service: str
    status: IncidentStatus = IncidentStatus.OPEN
    outcome: OutcomeStatus | None = None
    outcome_notes: str | None = None
    outcome_updated_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    memory_sync: dict[str, object] | None = None

    @field_validator("created_at", "updated_at", "outcome_updated_at", mode="before")
    @classmethod
    def ensure_utc_timezone(cls, value: datetime | str | None) -> datetime | str | None:
        """Attach UTC tzinfo when reading naive datetimes back from SQLite."""
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value
