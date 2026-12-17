import type {
  HealthResponse,
  IncidentAnalysisResponse,
  IncidentCreatePayload,
  IncidentOutcomeUpdatePayload,
  IncidentResponse,
  MemoryBankOverviewResponse,
  MemoryComparisonResponse,
  MemoryRecallResponse,
  ReflectInsightResponse,
} from "../types/incident";

const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

export class ApiClientError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      detail?: string | Array<{ msg?: string; loc?: Array<string | number> }>;
    };
    if (typeof body.detail === "string") {
      return body.detail;
    }
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      return body.detail
        .map((item) => {
          const field = item.loc ? item.loc[item.loc.length - 1] : "field";
          return `${String(field)}: ${item.msg ?? "Invalid value"}`;
        })
        .join("; ");
    }
  } catch {
    // Fallback to HTTP status text when response body is not JSON.
  }
  return `Request failed (${response.status} ${response.statusText})`;
}

export async function checkBackendHealth(
  signal?: AbortSignal,
): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as HealthResponse;
}

export async function fetchIncidents(
  signal?: AbortSignal,
): Promise<IncidentResponse[]> {
  const response = await fetch(`${API_BASE_URL}/incidents`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as IncidentResponse[];
}

export async function createIncident(
  payload: IncidentCreatePayload,
): Promise<IncidentResponse> {
  const response = await fetch(`${API_BASE_URL}/incidents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as IncidentResponse;
}

export async function updateIncidentOutcome(
  incidentId: string,
  payload: IncidentOutcomeUpdatePayload,
): Promise<IncidentResponse> {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${encodeURIComponent(incidentId)}/outcome`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as IncidentResponse;
}

export async function analyzeIncident(
  incidentId: string,
  memoryEnabled?: boolean,
): Promise<IncidentAnalysisResponse> {
  const query =
    typeof memoryEnabled === "boolean"
      ? `?memory_enabled=${String(memoryEnabled)}`
      : "";
  const response = await fetch(
    `${API_BASE_URL}/incidents/${encodeURIComponent(incidentId)}/analyze${query}`,
    {
      method: "POST",
      headers: { Accept: "application/json" },
    },
  );

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as IncidentAnalysisResponse;
}

export async function fetchIncidentAnalyses(
  incidentId: string,
  signal?: AbortSignal,
): Promise<IncidentAnalysisResponse[]> {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${encodeURIComponent(incidentId)}/analyses`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    },
  );

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as IncidentAnalysisResponse[];
}

export async function fetchIncidentMemories(
  incidentId: string,
  signal?: AbortSignal,
): Promise<MemoryRecallResponse> {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${encodeURIComponent(incidentId)}/memories`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    },
  );

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as MemoryRecallResponse;
}

export async function compareIncidentMemory(
  incidentId: string,
): Promise<MemoryComparisonResponse> {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${encodeURIComponent(incidentId)}/compare`,
    {
      method: "POST",
      headers: { Accept: "application/json" },
    },
  );

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as MemoryComparisonResponse;
}

export async function fetchMemoryOverview(
  signal?: AbortSignal,
): Promise<MemoryBankOverviewResponse> {
  const response = await fetch(`${API_BASE_URL}/memory/overview`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as MemoryBankOverviewResponse;
}

export async function queryMemoryRecall(
  query: string,
  limit = 8,
): Promise<MemoryRecallResponse> {
  const response = await fetch(`${API_BASE_URL}/memory/recall`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, limit }),
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as MemoryRecallResponse;
}

export async function queryMemoryReflect(
  query: string,
  context?: string,
): Promise<ReflectInsightResponse> {
  const response = await fetch(`${API_BASE_URL}/memory/reflect`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, context }),
  });

  if (!response.ok) {
    throw new ApiClientError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as ReflectInsightResponse;
}
