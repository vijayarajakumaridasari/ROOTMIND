"""Automated tests for Stage 4 Hindsight retain, recall, reflect, and comparison."""

from collections.abc import Generator
import json
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_groq_client_override, get_hindsight_client_override
from app.core.config import Settings, get_settings
from app.core.database import Base, build_engine, get_db
from app.main import app


class _MockHindsightClient:
    def __init__(self, fail_on: str | None = None, empty_recall: bool = False) -> None:
        self.fail_on = fail_on
        self.empty_recall = empty_recall
        self.retained_calls: list[dict[str, object]] = []
        self.recall_calls: list[dict[str, object]] = []
        self.reflect_calls: list[dict[str, object]] = []
        self.banks_created: list[dict[str, object]] = []

    def create_bank(self, **kwargs: object) -> object:
        if self.fail_on == "create_bank":
            raise RuntimeError("401 Unauthorized")
        self.banks_created.append(kwargs)
        return SimpleNamespace(bank_id=kwargs.get("bank_id"), name=kwargs.get("name"))

    def retain(self, **kwargs: object) -> object:
        if self.fail_on == "retain":
            raise RuntimeError("502 Bad Gateway")
        self.retained_calls.append(kwargs)
        return SimpleNamespace(success=True, bank_id=kwargs.get("bank_id"), items_count=1)

    def recall(self, **kwargs: object) -> object:
        if self.fail_on == "recall":
            raise RuntimeError("Request timed out")
        self.recall_calls.append(kwargs)
        if self.empty_recall:
            return SimpleNamespace(results=[])
        return SimpleNamespace(
            results=[
                SimpleNamespace(
                    id="mem-hist-1",
                    text="Verified Resolution Outcome for orders-db: PgBouncer transaction pooling SUCCEEDED.",
                    type="experience",
                    context="resolution_outcome",
                    tags=["service:orders-db", "resolution_outcome", "outcome:succeeded"],
                    metadata={"service": "orders-db", "outcome": "succeeded"},
                    scores={"semantic": 0.92},
                    occurred_start="2026-12-10T10:00:00Z",
                    proof_count=1,
                ),
                SimpleNamespace(
                    id="mem-hist-2",
                    text="Attempted blind pod restart on orders-db FAILED; idle connections persisted.",
                    type="experience",
                    context="resolution_outcome",
                    tags=["service:orders-db", "resolution_outcome", "outcome:failed"],
                    metadata={"service": "orders-db", "outcome": "failed"},
                    scores={"semantic": 0.87},
                    occurred_start="2026-12-08T10:00:00Z",
                    proof_count=1,
                ),
            ]
        )

    def reflect(self, **kwargs: object) -> object:
        if self.fail_on == "reflect":
            raise RuntimeError("401 Unauthorized")
        self.reflect_calls.append(kwargs)
        if self.empty_recall:
            return SimpleNamespace(text="", based_on={})
        return SimpleNamespace(
            text="Across orders-db incidents, enabling PgBouncer succeeded while restarting API pods alone failed.",
            based_on={"experiences": ["mem-hist-1", "mem-hist-2"]},
        )

    def list_memories(self, **kwargs: object) -> object:
        if self.fail_on == "list_memories":
            raise RuntimeError("502 Bad Gateway")
        items = [
            SimpleNamespace(
                id="mem-hist-1",
                text="PgBouncer transaction pooling SUCCEEDED.",
                fact_type="experience",
                context="resolution_outcome",
                tags=["service:orders-db", "outcome:succeeded"],
                metadata={"service": "orders-db"},
                occurred_start="2026-12-10T10:00:00Z",
                document_id="outcome-1",
            )
        ]
        return SimpleNamespace(items=items, total=len(items))

    def list_mental_models(self, **kwargs: object) -> object:
        return SimpleNamespace(items=[SimpleNamespace(id="mm-1")])


class _RecordingGroqClient:
    def __init__(self) -> None:
        self.prompts_seen: list[str] = []
        self.chat = SimpleNamespace(completions=self)

    def create(self, **kwargs: object) -> object:
        messages = kwargs["messages"]
        assert isinstance(messages, list)
        user_prompt = str(messages[1]["content"])
        self.prompts_seen.append(user_prompt)

        has_memory = "Historical Context Recalled from Hindsight Memory" in user_prompt
        payload = {
            "root_cause_hypotheses": [
                {
                    "hypothesis": (
                        "Connection pool saturation matching prior orders-db incident where PgBouncer resolved the bottleneck."
                        if has_memory
                        else "Possible database connection exhaustion."
                    ),
                    "affected_component": "orders-db",
                    "likelihood": "high",
                }
            ],
            "supporting_evidence": (
                [
                    "Current log reports remaining connection slots reserved.",
                    "Hindsight memory mem-hist-1 confirms PgBouncer pooling succeeded previously.",
                ]
                if has_memory
                else ["Current log reports remaining connection slots reserved."]
            ),
            "confidence_level": "high" if has_memory else "medium",
            "confidence_rationale": (
                "Confirmed pattern with historical succeeded/failed outcomes from Hindsight."
                if has_memory
                else "No historical incident context was supplied."
            ),
            "recommended_remediations": [
                {
                    "step_title": (
                        "Enable PgBouncer transaction pooling (avoid blind pod restart)"
                        if has_memory
                        else "Inspect active database sessions"
                    ),
                    "rationale": (
                        "Prior outcome data shows PgBouncer succeeded while blind restarts failed."
                        if has_memory
                        else "Check pg_stat_activity."
                    ),
                    "risk_level": "low",
                    "diagnostic_command_preview": "SHOW max_connections;",
                    "read_only": True,
                }
            ],
            "prevention_suggestions": ["Alert at 80% connection slot utilization."],
        }
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))]
        )


@pytest.fixture
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_url = f"sqlite:///{tmp_path / 'test_hindsight.db'}"
    test_engine = build_engine(db_url)
    Base.metadata.create_all(bind=test_engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=test_engine,
        expire_on_commit=False,
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: Settings(
        groq_api_key="gsk_test_only",
        hindsight_base_url="https://api.hindsight.vectorize.io",
        hindsight_api_key="hsk_test_only",
        hindsight_bank_id="rootmind-incidents",
    )
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def test_retain_incident_and_outcomes_succeeded_and_failed(client: TestClient) -> None:
    hs_mock = _MockHindsightClient()
    app.dependency_overrides[get_hindsight_client_override] = lambda: hs_mock

    create_resp = client.post(
        "/incidents",
        json={
            "title": "PostgreSQL connection pool exhausted",
            "description": "FATAL: remaining connection slots are reserved",
            "severity": "critical",
            "service": "orders-db",
        },
    )
    assert create_resp.status_code == 201
    body = create_resp.json()
    assert body["memory_sync"]["synced"] is True
    assert body["memory_sync"]["operation"] == "retain_incident"
    assert len(hs_mock.retained_calls) == 1
    assert "incident_fact" in hs_mock.retained_calls[0]["tags"]

    incident_id = body["id"]

    fail_resp = client.patch(
        f"/incidents/{incident_id}/outcome",
        json={"outcome": "failed", "notes": "Pod restart failed to clear idle sessions"},
    )
    assert fail_resp.status_code == 200
    assert fail_resp.json()["memory_sync"]["synced"] is True
    assert "outcome:failed" in hs_mock.retained_calls[1]["tags"]

    win_resp = client.patch(
        f"/incidents/{incident_id}/outcome",
        json={"outcome": "succeeded", "notes": "PgBouncer pooling resolved saturation"},
    )
    assert win_resp.status_code == 200
    assert win_resp.json()["memory_sync"]["synced"] is True
    assert "outcome:succeeded" in hs_mock.retained_calls[2]["tags"]


def test_recall_reflect_and_overview_endpoints(client: TestClient) -> None:
    hs_mock = _MockHindsightClient()
    app.dependency_overrides[get_hindsight_client_override] = lambda: hs_mock

    inc = client.post(
        "/incidents",
        json={
            "title": "orders-db connection timeout",
            "description": "Pool timeout after 30s",
            "severity": "high",
            "service": "orders-db",
        },
    ).json()

    mem_resp = client.get(f"/incidents/{inc['id']}/memories")
    assert mem_resp.status_code == 200
    mem_body = mem_resp.json()
    assert mem_body["total_returned"] == 2
    assert "outcome:succeeded" in mem_body["results"][0]["tags"]
    assert "outcome:failed" in mem_body["results"][1]["tags"]

    custom_recall = client.post("/memory/recall", json={"query": "PgBouncer orders-db"})
    assert custom_recall.status_code == 200
    assert custom_recall.json()["total_returned"] == 2

    reflect_resp = client.post(
        "/memory/reflect",
        json={"query": "What remediation patterns succeeded or failed for orders-db?"},
    )
    assert reflect_resp.status_code == 200
    reflect_body = reflect_resp.json()
    assert reflect_body["is_verified_fact"] is False
    assert reflect_body["based_on_count"] == 2
    assert "PgBouncer" in reflect_body["insight_text"]

    overview = client.get("/memory/overview")
    assert overview.status_code == 200
    assert overview.json()["total_memories"] == 1
    assert overview.json()["mental_models_count"] == 1


def test_memory_off_vs_on_comparison_passes_context_to_groq(client: TestClient) -> None:
    hs_mock = _MockHindsightClient()
    groq_mock = _RecordingGroqClient()
    app.dependency_overrides[get_hindsight_client_override] = lambda: hs_mock
    app.dependency_overrides[get_groq_client_override] = lambda: groq_mock

    inc = client.post(
        "/incidents",
        json={
            "title": "orders-db connection saturation",
            "description": "FATAL: remaining connection slots are reserved",
            "severity": "critical",
            "service": "orders-db",
        },
    ).json()

    cmp_resp = client.post(f"/incidents/{inc['id']}/compare")
    assert cmp_resp.status_code == 200
    cmp_body = cmp_resp.json()

    # Verify Groq actually received two distinct prompts: OFF (no Hindsight) vs ON (with Hindsight)
    assert len(groq_mock.prompts_seen) == 2
    assert "Historical Context Recalled from Hindsight Memory" not in groq_mock.prompts_seen[0]
    assert "Historical Context Recalled from Hindsight Memory" in groq_mock.prompts_seen[1]
    assert "PgBouncer transaction pooling SUCCEEDED" in groq_mock.prompts_seen[1]

    assert cmp_body["memory_off"]["ai_analysis"]["analysis_mode"] == "groq_stateless"
    assert cmp_body["memory_off"]["ai_analysis"]["recalled_memories_count"] == 0
    assert cmp_body["memory_on"]["ai_analysis"]["analysis_mode"] == "hindsight_augmented"
    assert cmp_body["memory_on"]["ai_analysis"]["recalled_memories_count"] == 2
    assert cmp_body["diff"]["memories_retrieved_count"] == 2

    # Confirm persisted analyses in SQLite preserve recalled memory context
    analyses = client.get(f"/incidents/{inc['id']}/analyses").json()
    assert len(analyses) == 2
    assert analyses[0]["ai_analysis"]["analysis_mode"] == "hindsight_augmented"
    assert analyses[0]["ai_analysis"]["recalled_memories_count"] == 2


def test_reflect_empty_bank_does_not_fabricate_facts(client: TestClient) -> None:
    hs_mock = _MockHindsightClient(empty_recall=True)
    app.dependency_overrides[get_hindsight_client_override] = lambda: hs_mock

    resp = client.post(
        "/memory/reflect",
        json={"query": "What patterns exist in empty bank?"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["is_verified_fact"] is False
    assert body["based_on_count"] == 0
    assert "No accumulated patterns" in body["insight_text"]


def test_hindsight_error_handling_and_non_blocking_sqlite(client: TestClient) -> None:
    # 1. Missing Hindsight API key returns 503 for memory endpoints, while SQLite incident save still works
    app.dependency_overrides[get_settings] = lambda: Settings(
        groq_api_key="gsk_test_only",
        hindsight_base_url="https://api.hindsight.vectorize.io",
        hindsight_api_key=None,
    )
    app.dependency_overrides[get_hindsight_client_override] = lambda: None

    inc_resp = client.post(
        "/incidents",
        json={
            "title": "SQLite resilience check",
            "description": "Error log preserved even if Hindsight unconfigured",
            "severity": "medium",
            "service": "billing-api",
        },
    )
    assert inc_resp.status_code == 201
    assert inc_resp.json()["memory_sync"]["synced"] is False
    assert client.get("/memory/overview").status_code == 503

    # 2. Upstream timeout returns 504 cleanly
    app.dependency_overrides[get_settings] = lambda: Settings(
        groq_api_key="gsk_test_only",
        hindsight_base_url="https://api.hindsight.vectorize.io",
        hindsight_api_key="hsk_test_only",
    )
    app.dependency_overrides[get_hindsight_client_override] = lambda: _MockHindsightClient(
        fail_on="recall"
    )
    assert client.post("/memory/recall", json={"query": "orders-db"}).status_code == 504
    assert client.get(f"/incidents/{uuid4()}/memories").status_code == 404

