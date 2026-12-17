"""Groq API client wrapper for structured incident root-cause analysis."""

import json
from typing import Any

from fastapi import status
from groq import (
    APIConnectionError,
    APIError,
    APITimeoutError,
    AuthenticationError,
    Groq,
    NotFoundError,
    RateLimitError,
)
from pydantic import ValidationError

from app.core.config import Settings
from app.models.incident import Incident
from app.schemas.analysis import GroqStructuredOutput
from app.schemas.memory import RecalledMemoryItem

PREFERRED_FALLBACK_MODELS = (
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
)

NON_CHAT_MODEL_MARKERS = ("whisper", "orpheus", "prompt-guard", "tts", "stt")

SYSTEM_PROMPT = """You are ROOTMIND, an experienced site reliability engineering (SRE) diagnostic assistant.
Analyze the verified software incident data provided by the user and return ONLY a valid JSON object matching this exact schema:

{
  "root_cause_hypotheses": [
    {
      "hypothesis": "string (concise technical explanation of likely root cause)",
      "affected_component": "string (service, database, queue, network, or config layer)",
      "likelihood": "low | medium | high"
    }
  ],
  "supporting_evidence": [
    "string (quote or reference ONLY facts/signals directly present in the provided title, service, severity, description, or explicitly provided Hindsight historical memory)"
  ],
  "confidence_level": "low | medium | high",
  "confidence_rationale": "string (explain why confidence is low/medium/high and what telemetry is missing)",
  "recommended_remediations": [
    {
      "step_title": "string (clear human-in-the-loop action)",
      "rationale": "string (why this helps verify or mitigate safely)",
      "risk_level": "low | medium | high",
      "diagnostic_command_preview": "string or null (optional read-only inspection query/command for an engineer to review; never destructive)",
      "read_only": true
    }
  ],
  "prevention_suggestions": [
    "string (monitoring, alerting, architecture, or config safeguard to prevent recurrence)"
  ]
}

Strict rules:
1. Never invent log lines, stack frames, timestamps, or metrics that were not provided.
2. Treat every root cause and fix as an unverified hypothesis requiring engineer confirmation.
3. Never claim that any command or fix has been executed automatically.
4. When Hindsight historical memories are provided, distinguish them clearly from current incident telemetry, prioritize fixes that previously SUCCEEDED, and warn against fixes that previously FAILED.
5. Keep arrays concise (1-4 hypotheses, 1-5 evidence items, 1-4 remediation steps, 1-4 prevention suggestions).
6. Output valid JSON only — no markdown fences or extra commentary."""


class GroqNotConfiguredError(Exception):
    """Raised when GROQ_API_KEY is missing from backend environment settings."""


class GroqUpstreamError(Exception):
    """Raised when Groq API inference fails or returns invalid structured output."""

    def __init__(self, message: str, status_code: int = status.HTTP_502_BAD_GATEWAY) -> None:
        super().__init__(message)
        self.status_code = status_code


def _build_user_prompt(
    incident: Incident,
    recalled_memories: list[RecalledMemoryItem] | None = None,
    reflect_summary: str | None = None,
) -> str:
    sections = [
        (
            "Analyze the following verified current incident record:\n"
            f"- Title: {incident.title}\n"
            f"- Affected Service: {incident.service}\n"
            f"- Severity: {incident.severity}\n"
            f"- Current Status: {incident.status}\n"
            f"- Error Log / Description:\n{incident.description}"
        )
    ]

    if recalled_memories:
        memory_lines = []
        for idx, mem in enumerate(recalled_memories, start=1):
            tag_info = f" | tags={', '.join(mem.tags)}" if mem.tags else ""
            time_info = f" | occurred={mem.occurred_at}" if mem.occurred_at else ""
            memory_lines.append(
                f"{idx}. [{mem.memory_type}{tag_info}{time_info}] {mem.text}"
            )
        sections.append(
            "Historical Context Recalled from Hindsight Memory (past incidents & outcomes):\n"
            + "\n".join(memory_lines)
        )

    if reflect_summary:
        sections.append(
            "Hindsight Reflect Synthesis (cross-incident pattern guidance, unverified):\n"
            f"{reflect_summary}"
        )

    return "\n\n".join(sections)


def _extract_safe_api_error_detail(exc: APIError) -> str:
    body = getattr(exc, "body", None)
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict) and isinstance(err.get("message"), str):
            return err["message"]
    return "Groq API returned an upstream error while analyzing the incident."


def _select_fallback_model(client: Any, excluded_model: str) -> str | None:
    """Query available Groq models and pick an active chat model if the configured one is unavailable."""
    models_ns = getattr(client, "models", None)
    if models_ns is None or not hasattr(models_ns, "list"):
        return None

    try:
        available = [
            m.id for m in models_ns.list().data if getattr(m, "id", None) and m.id != excluded_model
        ]
    except Exception:
        return None

    for candidate in PREFERRED_FALLBACK_MODELS:
        if candidate in available:
            return candidate

    for model_id in available:
        lower = model_id.lower()
        if not any(marker in lower for marker in NON_CHAT_MODEL_MARKERS):
            return model_id
    return None


def _run_completion(
    client: Any,
    model_name: str,
    user_prompt: str,
    temperature: float,
) -> Any:
    return client.chat.completions.create(
        model=model_name,
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
        temperature=temperature,
        response_format={"type": "json_object"},
    )


def analyze_incident_with_groq(
    incident: Incident,
    settings: Settings,
    client: Any | None = None,
    recalled_memories: list[RecalledMemoryItem] | None = None,
    reflect_summary: str | None = None,
) -> tuple[GroqStructuredOutput, str]:
    """Call Groq chat completions in JSON mode and return validated output + model used."""
    if client is None:
        if not settings.groq_api_key:
            raise GroqNotConfiguredError(
                "GROQ_API_KEY is not configured in backend environment variables."
            )
        client = Groq(
            api_key=settings.groq_api_key,
            timeout=settings.groq_timeout_seconds,
        )

    user_prompt = _build_user_prompt(
        incident=incident,
        recalled_memories=recalled_memories,
        reflect_summary=reflect_summary,
    )

    used_model = settings.groq_model
    try:
        try:
            completion = _run_completion(client, used_model, user_prompt, settings.groq_temperature)
        except NotFoundError as not_found_exc:
            fallback_model = _select_fallback_model(client, used_model)
            if not fallback_model:
                raise GroqUpstreamError(
                    _extract_safe_api_error_detail(not_found_exc),
                    status_code=status.HTTP_502_BAD_GATEWAY,
                ) from not_found_exc
            used_model = fallback_model
            completion = _run_completion(client, used_model, user_prompt, settings.groq_temperature)
    except AuthenticationError as exc:
        raise GroqUpstreamError(
            "Groq API authentication failed. Verify GROQ_API_KEY in backend/.env.",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc
    except RateLimitError as exc:
        raise GroqUpstreamError(
            "Groq API rate limit exceeded. Please retry shortly.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        ) from exc
    except APITimeoutError as exc:
        raise GroqUpstreamError(
            "Groq API request timed out while analyzing the incident.",
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
        ) from exc
    except APIConnectionError as exc:
        raise GroqUpstreamError(
            "Unable to reach the Groq API service.",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc
    except APIError as exc:
        raise GroqUpstreamError(
            _extract_safe_api_error_detail(exc),
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc

    choices = getattr(completion, "choices", None)
    if not choices:
        raise GroqUpstreamError("Groq API returned an empty completion response.")

    raw_content = getattr(choices[0].message, "content", None)
    if not raw_content:
        raise GroqUpstreamError("Groq API returned an empty analysis message.")

    try:
        parsed = json.loads(raw_content)
        return GroqStructuredOutput.model_validate(parsed), used_model
    except (json.JSONDecodeError, ValidationError) as exc:
        raise GroqUpstreamError(
            "Groq API returned malformed analysis JSON that failed schema validation."
        ) from exc
