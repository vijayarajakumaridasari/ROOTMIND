"""Automated tests for Stage 3 Groq AI incident analysis endpoints."""

from collections.abc import Generator
import json
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
from groq import AuthenticationError, NotFoundError
import httpx
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.api.incidents import get_groq_client_override
from app.core.config import Settings, get_settings
from app.core.database import Base, build_engine, get_db
from app.main import app


class _MockCompletions:
    def __init__(self, response_content: str | None = None, exc: Exception | None = None) -> None:
        self._response_content = response_content
        self._exc = exc
        self.last_kwargs: dict[str, object] = {}

    def create(self, **kwargs: object) -> object:
        self.last_kwargs = kwargs
        if self._exc is not None:
            raise self._exc
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=self._response_content),
                )
            ]
        )


class _MockGroqClient:
    def __init__(self, response_content: str | None = None, exc: Exception | None = None) -> None:
        self.completions = _MockCompletions(response_content=response_content, exc=exc)
        self.chat = SimpleNamespace(completions=self.completions)


@pytest.fixture
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    """Create a TestClient backed by an isolated temporary SQLite database."""
    db_url = f"sqlite:///{tmp_path / 'test_analysis.db'}"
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
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def _create_sample_incident(client: TestClient) -> str:
    resp = client.post(
        "/incidents",
        json={
            "title": "PostgreSQL connection pool exhausted",
            "description": "FATAL: remaining connection slots are reserved for superuser connections; timeout 30000ms",
            "severity": "critical",
            "service": "orders-db",
        },
    )
    assert resp.status_code == 201
    return str(resp.json()["id"])


def test_analyze_incident_success_and_persistence(client: TestClient) -> None:
    incident_id = _create_sample_incident(client)
    valid_groq_json = json.dumps(
        {
            "root_cause_hypotheses": [
                {
                    "hypothesis": "Application worker connection pools exceeded PostgreSQL max_connections.",
                    "affected_component": "orders-db connection pool",
                    "likelihood": "high",
                }
            ],
            "supporting_evidence": [
                "Error text states: FATAL: remaining connection slots are reserved for superuser connections",
                "Service affected: orders-db with critical severity",
            ],
            "confidence_level": "high",
            "confidence_rationale": "Exact PostgreSQL slot exhaustion signature is present in the log.",
            "recommended_remediations": [
                {
                    "step_title": "Inspect active and idle sessions in pg_stat_activity",
                    "rationale": "Verify whether idle-in-transaction or leaked connections hold slots.",
                    "risk_level": "low",
                    "diagnostic_command_preview": "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;",
                    "read_only": True,
                }
            ],
            "prevention_suggestions": [
                "Place PgBouncer in front of orders-db and alert at 80% connection utilization.",
            ],
        }
    )

    mock_client = _MockGroqClient(response_content=valid_groq_json)
    app.dependency_overrides[get_groq_client_override] = lambda: mock_client

    analyze_resp = client.post(f"/incidents/{incident_id}/analyze")
    assert analyze_resp.status_code == 201
    body = analyze_resp.json()

    # Strict fact vs hypothesis separation
    assert body["verified_facts"]["incident_id"] == incident_id
    assert body["verified_facts"]["service"] == "orders-db"
    assert body["ai_analysis"]["is_verified_fact"] is False
    assert body["ai_analysis"]["auto_execution_enabled"] is False
    assert body["ai_analysis"]["confidence_level"] == "high"
    assert len(body["ai_analysis"]["root_cause_hypotheses"]) == 1
    assert len(body["ai_analysis"]["supporting_evidence"]) == 2
    assert body["ai_analysis"]["recommended_remediations"][0]["read_only"] is True
    assert len(body["ai_analysis"]["prevention_suggestions"]) == 1

    # Verify Groq prompt received incident fields
    messages = mock_client.completions.last_kwargs["messages"]
    assert isinstance(messages, list)
    assert "orders-db" in messages[1]["content"]
    assert "critical" in messages[1]["content"]

    # Persisted retrieval via GET /incidents/{id}/analyses
    history_resp = client.get(f"/incidents/{incident_id}/analyses")
    assert history_resp.status_code == 200
    items = history_resp.json()
    assert len(items) == 1
    assert items[0]["ai_analysis"]["analysis_id"] == body["ai_analysis"]["analysis_id"]


def test_analyze_missing_groq_key_returns_503(client: TestClient) -> None:
    incident_id = _create_sample_incident(client)
    app.dependency_overrides[get_settings] = lambda: Settings(groq_api_key=None)
    app.dependency_overrides[get_groq_client_override] = lambda: None

    resp = client.post(f"/incidents/{incident_id}/analyze")
    assert resp.status_code == 503
    assert "GROQ_API_KEY" in resp.json()["detail"]


def test_analyze_nonexistent_incident_returns_404(client: TestClient) -> None:
    missing_id = uuid4()
    assert client.post(f"/incidents/{missing_id}/analyze").status_code == 404
    assert client.get(f"/incidents/{missing_id}/analyses").status_code == 404


def test_analyze_malformed_groq_json_returns_502(client: TestClient) -> None:
    incident_id = _create_sample_incident(client)
    mock_client = _MockGroqClient(response_content="{invalid json")
    app.dependency_overrides[get_groq_client_override] = lambda: mock_client

    resp = client.post(f"/incidents/{incident_id}/analyze")
    assert resp.status_code == 502
    assert client.get(f"/incidents/{incident_id}/analyses").json() == []


def test_analyze_groq_auth_error_does_not_leak_secret(client: TestClient) -> None:
    incident_id = _create_sample_incident(client)
    fake_secret = "gsk_super_secret_should_never_leak"
    app.dependency_overrides[get_settings] = lambda: Settings(groq_api_key=fake_secret)

    dummy_request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    dummy_response = httpx.Response(status_code=401, request=dummy_request)
    auth_exc = AuthenticationError(
        f"Invalid API key {fake_secret}",
        response=dummy_response,
        body={"error": {"message": "Invalid key"}},
    )
    mock_client = _MockGroqClient(exc=auth_exc)
    app.dependency_overrides[get_groq_client_override] = lambda: mock_client

    resp = client.post(f"/incidents/{incident_id}/analyze")
    assert resp.status_code == 502
    assert fake_secret not in resp.text


def test_health_reports_ai_configured_flag_safely(client: TestClient) -> None:
    fake_secret = "gsk_test_only_secret_123"
    app.dependency_overrides[get_settings] = lambda: Settings(groq_api_key=fake_secret)

    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["ai_provider"] == "groq"
    assert body["ai_configured"] is True
    assert fake_secret not in resp.text


def test_analyze_falls_back_when_configured_model_not_found(client: TestClient) -> None:
    incident_id = _create_sample_incident(client)
    valid_json = json.dumps(
        {
            "root_cause_hypotheses": [
                {
                    "hypothesis": "Pool exhaustion due to unclosed worker sessions.",
                    "affected_component": "orders-db",
                    "likelihood": "high",
                }
            ],
            "supporting_evidence": ["Description mentions connection slots reserved."],
            "confidence_level": "medium",
            "confidence_rationale": "Exact slot error is present; pool metrics missing.",
            "recommended_remediations": [
                {
                    "step_title": "Check pg_stat_activity",
                    "rationale": "Inspect active sessions safely.",
                    "risk_level": "low",
                    "diagnostic_command_preview": "SELECT count(*) FROM pg_stat_activity;",
                    "read_only": True,
                }
            ],
            "prevention_suggestions": ["Monitor connection utilization."],
        }
    )

    dummy_req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    dummy_resp = httpx.Response(status_code=404, request=dummy_req)
    not_found_exc = NotFoundError(
        "Model not found",
        response=dummy_resp,
        body={"error": {"message": "Model not found"}},
    )

    class _FallbackClient:
        def __init__(self) -> None:
            self.calls: list[str] = []
            self.chat = SimpleNamespace(completions=self)
            self.models = SimpleNamespace(
                list=lambda: SimpleNamespace(
                    data=[SimpleNamespace(id="openai/gpt-oss-120b")]
                )
            )

        def create(self, **kwargs: object) -> object:
            model = str(kwargs["model"])
            self.calls.append(model)
            if model == "llama-3.3-70b-versatile":
                raise not_found_exc
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=valid_json))]
            )

    app.dependency_overrides[get_settings] = lambda: Settings(
        groq_api_key="gsk_dummy",
        groq_model="llama-3.3-70b-versatile",
    )
    fallback_client = _FallbackClient()
    app.dependency_overrides[get_groq_client_override] = lambda: fallback_client

    resp = client.post(f"/incidents/{incident_id}/analyze")
    assert resp.status_code == 201
    body = resp.json()
    assert fallback_client.calls == ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"]
    assert body["ai_analysis"]["model_name"] == "openai/gpt-oss-120b"

