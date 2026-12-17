"""Pydantic schemas for Hindsight retain, recall, reflect, and memory comparison."""

from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.analysis import IncidentAnalysisResponse


class MemorySyncStatus(BaseModel):
    """Non-blocking status of retaining an incident or outcome in Hindsight."""

    synced: bool
    bank_id: str
    operation: str
    error: str | None = None


class RecalledMemoryItem(BaseModel):
    """Single historical memory unit recalled from Hindsight."""

    id: str
    text: str
    memory_type: str = "experience"
    context: str | None = None
    tags: list[str] = Field(default_factory=list)
    metadata: dict[str, str] = Field(default_factory=dict)
    scores: dict[str, float] | None = None
    occurred_at: str | None = None
    proof_count: int | None = None


class MemoryRecallRequest(BaseModel):
    """Payload for custom semantic recall against the Hindsight bank."""

    query: str = Field(..., min_length=2, max_length=1000)
    limit: int = Field(default=8, ge=1, le=25)
    tags: list[str] | None = None


class MemoryRecallResponse(BaseModel):
    """Recalled historical incidents/memories returned by Hindsight."""

    bank_id: str
    query: str
    total_returned: int
    results: list[RecalledMemoryItem]


class MemoryReflectRequest(BaseModel):
    """Payload for Hindsight Reflect pattern synthesis."""

    query: str = Field(..., min_length=3, max_length=1000)
    context: str | None = Field(default=None, max_length=1000)


class ReflectInsightResponse(BaseModel):
    """Synthesized cross-incident insight produced by Hindsight Reflect."""

    bank_id: str
    query: str
    insight_text: str
    is_verified_fact: bool = False
    based_on_count: int = 0
    disclaimer: str = (
        "Synthesized pattern from accumulated Hindsight memories. "
        "Treat as guidance and verify against confirmed incident records."
    )


class RetainedMemoryItem(BaseModel):
    """Stored memory unit listed from the Hindsight bank."""

    id: str
    text: str
    fact_type: str | None = None
    context: str | None = None
    tags: list[str] = Field(default_factory=list)
    metadata: dict[str, str] = Field(default_factory=dict)
    occurred_at: str | None = None
    document_id: str | None = None


class MemoryBankOverviewResponse(BaseModel):
    """Overview of retained entries in the ROOTMIND Hindsight bank."""

    bank_id: str
    base_url: str
    total_memories: int
    memories: list[RetainedMemoryItem]
    mental_models_count: int = 0


class MemoryComparisonDiff(BaseModel):
    """Factual comparison metadata between Memory OFF and Memory ON runs."""

    memories_retrieved_count: int
    memory_off_model: str
    memory_on_model: str
    memory_off_hypotheses_count: int
    memory_on_hypotheses_count: int
    memory_off_remediations_count: int
    memory_on_remediations_count: int
    recalled_memory_ids: list[str]
    comparison_note: str


class MemoryComparisonResponse(BaseModel):
    """Side-by-side Groq analysis results without and with Hindsight memory."""

    incident_id: UUID
    memory_off: IncidentAnalysisResponse
    memory_on: IncidentAnalysisResponse
    recalled_memories: list[RecalledMemoryItem]
    reflect_insight: ReflectInsightResponse | None = None
    diff: MemoryComparisonDiff

