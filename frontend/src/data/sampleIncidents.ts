import type { DashboardIncident } from "../types/incident";

/**
 * Static UI preview dataset used only to illustrate dashboard layout before
 * Groq AI analysis and Hindsight memory services are connected in Stage 3.
 */
export const SAMPLE_INCIDENTS: DashboardIncident[] = [
  {
    id: "SAMPLE-104",
    title: "PostgreSQL connection pool exhausted during checkout surge",
    description:
      "FATAL: remaining connection slots are reserved for non-replication superuser connections. Connection acquisition timed out after 30000ms in orders-db primary.",
    severity: "critical",
    service: "orders-db",
    status: "investigating",
    createdAt: "2026-12-17T08:42:00Z",
    origin: "sample_preview",
    errorSignature: "PG::ConnectionBad / PoolTimeout (30000ms)",
    sampleAnalysis: {
      hypothesis:
        "UI Preview: Unbounded connection pool per worker combined with long-running reporting queries exhausted max_connections.",
      confidenceLabel: "Sample Layout (AI Pending Stage 3)",
      affectedLayer: "Database Connection Pooling (PgBouncer / PostgreSQL)",
      evidenceUsed: [
        "Verified error log: FATAL remaining connection slots reserved",
        "Verified service tag: orders-db (critical severity)",
      ],
    },
    sampleMemories: [
      {
        id: "mem-prev-1",
        incidentRef: "INC-089",
        service: "orders-db",
        similarity: "94% preview match",
        hindsightLayer: "Experience",
        summary:
          "Identical pool saturation occurred after scaling API replicas without lowering per-pod pool size.",
        pastOutcome: "succeeded",
        pastFix:
          "Enabled PgBouncer transaction pooling and capped SQLAlchemy pool_size=5 per worker.",
        occurredAt: "2026-11-28",
      },
      {
        id: "mem-prev-2",
        incidentRef: "INC-076",
        service: "orders-db",
        similarity: "88% preview match",
        hindsightLayer: "Observation",
        summary:
          "Restarting application pods alone failed twice because idle connections remained open until TCP timeout.",
        pastOutcome: "failed",
        pastFix: "Rolling restart of API pods without terminating idle DB sessions.",
        occurredAt: "2026-11-11",
      },
    ],
    sampleRecommendations: [
      {
        id: "rec-1",
        stepTitle: "Verify active & idle-in-transaction DB sessions first",
        rationale:
          "Confirm whether runaway queries or leaked transactions are holding slots before changing pool limits.",
        riskLevel: "low",
        readOnlyCommandPreview:
          "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;",
      },
      {
        id: "rec-2",
        stepTitle: "Lower per-replica app pool size behind PgBouncer",
        rationale:
          "Preview pattern from INC-089 suggests capping app-side pool sizes rather than simply restarting pods.",
        riskLevel: "medium",
      },
    ],
  },
  {
    id: "SAMPLE-103",
    title: "Checkout API returning intermittent 502 Bad Gateway",
    description:
      "upstream prematurely closed connection while reading response header from upstream, client: 10.24.8.14, upstream: http://checkout-api:8080/v2/confirm",
    severity: "high",
    service: "checkout-api",
    status: "open",
    createdAt: "2026-12-17T07:15:00Z",
    origin: "sample_preview",
    errorSignature: "HTTP 502 / Upstream Keepalive Reset",
    sampleAnalysis: {
      hypothesis:
        "UI Preview: Downstream service idle keep-alive timeout is shorter than ingress proxy connection reuse window.",
      confidenceLabel: "Sample Layout (AI Pending Stage 3)",
      affectedLayer: "Ingress Proxy <-> Node/HTTP Keepalive",
      evidenceUsed: [
        "Verified error log: upstream prematurely closed connection",
        "Verified endpoint path: /v2/confirm",
      ],
    },
    sampleMemories: [
      {
        id: "mem-prev-3",
        incidentRef: "INC-064",
        service: "checkout-api",
        similarity: "91% preview match",
        hindsightLayer: "Mental Model",
        summary:
          "When ingress proxy timeout (60s) exceeds app keepAliveTimeout (5s), race conditions trigger 502 spikes under burst load.",
        pastOutcome: "succeeded",
        pastFix:
          "Aligned server keepAliveTimeout to 65000ms (> ingress idle timeout).",
        occurredAt: "2026-10-19",
      },
    ],
    sampleRecommendations: [
      {
        id: "rec-3",
        stepTitle: "Compare ingress idle timeout against checkout-api keepalive",
        rationale:
          "Verify timeout alignment in service config before rolling back recent deployment.",
        riskLevel: "low",
      },
    ],
  },
  {
    id: "SAMPLE-102",
    title: "Auth service Redis session cache eviction spike",
    description:
      "OOM command not allowed when used memory > 'maxmemory'; spike in 401 re-authentication prompts across mobile clients.",
    severity: "medium",
    service: "auth-service",
    status: "resolved",
    createdAt: "2026-12-16T19:20:00Z",
    origin: "sample_preview",
    errorSignature: "Redis OOM / maxmemory exceeded",
    recordedOutcome: "succeeded",
    sampleAnalysis: {
      hypothesis:
        "UI Preview: Refresh token TTL regression caused unbounded session key growth inside Redis cluster.",
      confidenceLabel: "Sample Layout (AI Pending Stage 3)",
      affectedLayer: "In-Memory Session Store (Redis)",
      evidenceUsed: [
        "Verified error log: used memory > maxmemory",
        "Verified symptom: 401 re-authentication prompts",
      ],
    },
    sampleMemories: [
      {
        id: "mem-prev-4",
        incidentRef: "INC-051",
        service: "auth-service",
        similarity: "86% preview match",
        hindsightLayer: "Experience",
        summary:
          "Missing TTL on ephemeral OAuth state keys caused gradual memory exhaustion over 18 hours.",
        pastOutcome: "succeeded",
        pastFix: "Enforced 900s EXPIRE on OAuth state keys and set volatile-lru.",
        occurredAt: "2026-09-30",
      },
    ],
    sampleRecommendations: [
      {
        id: "rec-4",
        stepTitle: "Inspect keyspace TTL distribution for session prefixes",
        rationale:
          "Check whether keys without expiration are accumulating in Redis.",
        riskLevel: "low",
        readOnlyCommandPreview: "redis-cli --bigkeys --scan",
      },
    ],
  },
];

