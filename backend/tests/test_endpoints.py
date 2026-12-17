"""Automated tests for persistent ROOTMIND backend endpoints."""

from collections.abc import Generator
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base, build_engine, get_db
from app.main import app


@pytest.fixture
def temp_db_path(tmp_path: Path) -> Path:
    """Provide an isolated temporary SQLite file path for each test."""
    return tmp_path / "test_rootmind.db"


@pytest.fixture
def client(temp_db_path: Path) -> Generator[TestClient, None, None]:
    """Create a TestClient backed by a fresh temporary SQLite database."""
    db_url = f"sqlite:///{temp_db_path}"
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


def test_read_root(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "ROOTMIND API"
    assert body["status"] == "running"


def test_health_check_reports_database(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database_backend"] == "sqlite"
    assert body["database_status"] == "connected"
    assert "timestamp" in body


def test_create_and_list_incidents(client: TestClient) -> None:
    payload_1 = {
        "title": "Checkout API 502 Bad Gateway",
        "description": "Upstream connection reset after deploy v2.14.0",
        "severity": "high",
        "service": "checkout-api",
    }
    payload_2 = {
        "title": "PostgreSQL connection pool exhausted",
        "description": "FATAL: remaining connection slots are reserved for superuser connections",
        "severity": "critical",
        "service": "orders-db",
    }

    r1 = client.post("/incidents", json=payload_1)
    assert r1.status_code == 201
    created_1 = r1.json()
    assert created_1["status"] == "open"
    assert created_1["outcome"] is None

    r2 = client.post("/incidents", json=payload_2)
    assert r2.status_code == 201
    created_2 = r2.json()

    list_resp = client.get("/incidents")
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) == 2
    # Ordered newest first
    assert items[0]["id"] == created_2["id"]
    assert items[1]["id"] == created_1["id"]

    single_resp = client.get(f"/incidents/{created_1['id']}")
    assert single_resp.status_code == 200
    assert single_resp.json()["title"] == payload_1["title"]


def test_update_incident_outcome_lifecycle(client: TestClient) -> None:
    create_resp = client.post(
        "/incidents",
        json={
            "title": "Redis cache OOM",
            "description": "OOM command not allowed when used memory > maxmemory",
            "severity": "medium",
            "service": "auth-service",
        },
    )
    assert create_resp.status_code == 201
    incident_id = create_resp.json()["id"]

    fail_resp = client.patch(
        f"/incidents/{incident_id}/outcome",
        json={"outcome": "failed", "notes": "Restarting auth pods did not clear keys"},
    )
    assert fail_resp.status_code == 200
    fail_body = fail_resp.json()
    assert fail_body["outcome"] == "failed"
    assert fail_body["status"] == "investigating"
    assert fail_body["outcome_notes"] == "Restarting auth pods did not clear keys"
    assert fail_body["outcome_updated_at"] is not None

    win_resp = client.patch(
        f"/incidents/{incident_id}/outcome",
        json={"outcome": "succeeded", "notes": "Added TTL to OAuth state keys"},
    )
    assert win_resp.status_code == 200
    win_body = win_resp.json()
    assert win_body["outcome"] == "succeeded"
    assert win_body["status"] == "resolved"


def test_validation_and_not_found_errors(client: TestClient) -> None:
    invalid_incident = client.post(
        "/incidents",
        json={
            "title": "DB error",
            "description": "Timeout",
            "severity": "urgent",
            "service": "orders-db",
        },
    )
    assert invalid_incident.status_code == 422

    invalid_outcome = client.patch(
        f"/incidents/{uuid4()}/outcome",
        json={"outcome": "ignored"},
    )
    assert invalid_outcome.status_code == 422

    missing_incident = client.patch(
        f"/incidents/{uuid4()}/outcome",
        json={"outcome": "succeeded"},
    )
    assert missing_incident.status_code == 404

    malformed_uuid = client.get("/incidents/not-a-uuid")
    assert malformed_uuid.status_code == 422


def test_persistence_across_engine_restart(temp_db_path: Path) -> None:
    db_url = f"sqlite:///{temp_db_path}"

    # Session 1: create and update outcome
    engine_1 = build_engine(db_url)
    Base.metadata.create_all(bind=engine_1)
    Session1 = sessionmaker(autocommit=False, autoflush=False, bind=engine_1, expire_on_commit=False)
    app.dependency_overrides[get_db] = lambda: (yield from _yield_session(Session1))
    with TestClient(app) as client_1:
        created = client_1.post(
            "/incidents",
            json={
                "title": "Persistent restart check",
                "description": "Simulated crash recovery verification",
                "severity": "high",
                "service": "billing-worker",
            },
        ).json()
        client_1.patch(
            f"/incidents/{created['id']}/outcome",
            json={"outcome": "succeeded"},
        )
    app.dependency_overrides.clear()
    engine_1.dispose()

    # Session 2: brand-new engine pointing at the same SQLite file
    engine_2 = build_engine(db_url)
    Session2 = sessionmaker(autocommit=False, autoflush=False, bind=engine_2, expire_on_commit=False)
    app.dependency_overrides[get_db] = lambda: (yield from _yield_session(Session2))
    try:
        with TestClient(app) as client_2:
            items = client_2.get("/incidents").json()
            assert len(items) == 1
            assert items[0]["id"] == created["id"]
            assert items[0]["outcome"] == "succeeded"
            assert items[0]["status"] == "resolved"
    finally:
        app.dependency_overrides.clear()
        engine_2.dispose()


def _yield_session(factory: sessionmaker[Session]) -> Generator[Session, None, None]:
    db = factory()
    try:
        yield db
    finally:
        db.close()


def test_cors_allows_local_react_origin(client: TestClient) -> None:
    response = client.options(
        "/incidents",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "PATCH",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
