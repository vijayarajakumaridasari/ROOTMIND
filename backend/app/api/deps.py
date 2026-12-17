"""Shared FastAPI dependency hooks for backend routers."""

from typing import Any


def get_groq_client_override() -> Any | None:
    """Dependency hook allowing tests to inject a mock Groq client."""
    return None


def get_hindsight_client_override() -> Any | None:
    """Dependency hook allowing tests to inject a mock Hindsight client."""
    return None

