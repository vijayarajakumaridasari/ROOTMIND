# ROOTMIND — Self-Learning AI Incident Response Agent

ROOTMIND is an AI-assisted software incident triage and operational memory system built with **React + Tailwind CSS**, **FastAPI**, **Groq**, **SQLite/PostgreSQL (SQLAlchemy)**, and **Hindsight Cloud** (`hindsight-client`). Instead of diagnosing every outage from scratch, ROOTMIND retains verified incident telemetry and resolution outcomes (both successful and failed), recalls relevant historical context before running root-cause analysis, and synthesizes cross-incident patterns.

> [!IMPORTANT]
> **Human-in-the-Loop Safety:** ROOTMIND never executes shell commands, infrastructure changes, or production fixes automatically. All AI root-cause hypotheses and remediation steps are strictly read-only, advisory proposals requiring engineer review.

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [Proposed Solution](#proposed-solution)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Hindsight Retain, Recall & Reflect Workflow](#hindsight-retain-recall--reflect-workflow)
- [Memory OFF vs. Memory ON Comparison](#memory-off-vs-memory-on-comparison)
- [Installation & Setup](#installation--setup)
- [Environment Variables](#environment-variables)
- [Actual Test & Verification Results](#actual-test--verification-results)
- [Hackathon Demo Instructions](#hackathon-demo-instructions)
- [Known Limitations & Future Scope](#known-limitations--future-scope)

---

## Problem Statement

Engineering and SRE teams repeatedly lose time re-investigating recurring production incidents—such as database connection pool exhaustion, upstream keepalive mismatches, or cache evictions—because post-incident lessons stay buried in chat threads or static runbooks. Stateless LLM log analyzers only see the current stack trace and cannot remember whether a suggested fix actually worked or failed during a previous outage.

---

## Proposed Solution

ROOTMIND pairs fast structured LLM diagnostics (**Groq API**) with **Hindsight Cloud** persistent agent memory while keeping **SQLite/PostgreSQL** as the operational source of truth:

1. **Strict Separation of Facts vs. Hypotheses:** Verified incident logs, metadata, and engineer-confirmed outcomes are stored in SQLAlchemy (`incidents`) and rendered separately from unverified AI hypotheses (`incident_analyses`).
2. **Compound Learning Loop:** Every incident, AI analysis, and human-verified resolution outcome (`succeeded`, `partially_worked`, or `failed`) is retained in Hindsight Cloud (`rootmind-incidents` bank).
3. **Auditable Memory Comparison:** Engineers can run side-by-side **Memory OFF** (stateless Groq) vs. **Memory ON** (Groq + Hindsight `recall` & `reflect`) analyses on the same incident to inspect how historical memory changes recommendations.

---

## Key Features

- **Incident Logging & Persistent History:** Create, filter, and search verified incidents via FastAPI (`POST /incidents`, `GET /incidents`, `GET /incidents/{id}`) backed by SQLite (or PostgreSQL via `DATABASE_URL`).
- **Groq AI Structured Root-Cause Analysis:** Analyzes incident title, affected service, severity, and error log (`POST /incidents/{id}/analyze`) to produce ranked hypotheses, supporting evidence, confidence level + rationale, read-only remediation steps, and prevention suggestions.
- **Hindsight Cloud Integration (`retain`, `recall`, `reflect`):**
  - Automatically retains verified incidents, AI hypotheses (tagged `ai_hypothesis`), and confirmed resolution outcomes (`PATCH /incidents/{id}/outcome`).
  - Recalls related past incidents and outcomes (`GET /incidents/{id}/memories`, `POST /memory/recall`).
  - Synthesizes cross-incident root causes and remediation patterns (`POST /memory/reflect`).
- **Memory OFF vs. Memory ON Side-by-Side Comparison:** Compares stateless Groq diagnostics against Hindsight-augmented Groq diagnostics (`POST /incidents/{id}/compare`).
- **Hindsight Memory Inspector UI:** Browse retained bank entries (`GET /memory/overview`), run semantic recall searches, and trigger Reflect synthesis from the React dashboard.
- **Transparent Health Monitoring:** `GET /health` reports live database, Groq configuration, and Hindsight Cloud connection readiness without exposing any secrets.

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons |
| **Backend** | Python 3.13, FastAPI, Pydantic v2 / `pydantic-settings`, Uvicorn |
| **AI Inference** | Groq Python SDK (`groq`), `openai/gpt-oss-120b` (JSON mode) |
| **Long-Term Memory** | Hindsight Cloud (`https://api.hindsight.vectorize.io`) via `hindsight-client` |
| **Operational Storage** | SQLAlchemy 2.0 (`sqlite:///./rootmind.db` local default; PostgreSQL-ready via `DATABASE_URL`) |
| **Testing** | Pytest + FastAPI `TestClient`, TypeScript (`tsc -b`) + Vite build |

---

## System Architecture

```mermaid
flowchart TD
    UI["React + Tailwind Dashboard (Vite :5173)"] -->|REST JSON over CORS| API["FastAPI Backend (:8000)"]

    subgraph Backend["Backend Services (Python)"]
        INC["Incident & Outcome Service"]
        GROQ_SVC["Groq Analysis Service (JSON Mode)"]
        HS_SVC["Hindsight Memory Service"]
    end

    API --> INC
    API --> GROQ_SVC
    API --> HS_SVC

    INC -->|Verified Facts & Outcomes| DB[("SQLite / PostgreSQL (rootmind.db)")]
    GROQ_SVC -->|Persisted Hypotheses & Context| DB
    GROQ_SVC -->|Structured Log Inference| GROQ["Groq API (openai/gpt-oss-120b)"]

    HS_SVC -->|Retain / Recall / Reflect / List| HS["Hindsight Cloud (rootmind-incidents bank)"]
    HS_SVC -.->|Recalled Context & Reflect Insights| GROQ_SVC
```

---

## Hindsight Retain, Recall & Reflect Workflow

ROOTMIND organizes incident memory in a dedicated Hindsight bank (`rootmind-incidents`):

1. **Retain (`POST /v1/default/banks/{bank_id}/memories`):**
   - **Incident Intake (`incident_intake`):** Retains verified incident title, service, severity, and error telemetry tagged with `service:<name>`, `severity:<level>`, and `incident_fact`.
   - **AI Analysis (`groq_analysis`):** Retains Groq hypotheses and recommended steps explicitly tagged `ai_hypothesis` so unverified guesses are never confused with confirmed outcomes.
   - **Resolution Outcome (`resolution_outcome`):** When an engineer clicks **Mark Fix Succeeded**, **Partially Worked**, or **Mark Fix Failed**, ROOTMIND retains the actual outcome and verification notes tagged `outcome:succeeded`, `outcome:partially_worked`, or `outcome:failed`.
2. **Recall (`POST /v1/default/banks/{bank_id}/memories/recall`):**
   - Before running Memory ON analysis—or when clicking **Recall Memories**—ROOTMIND queries Hindsight's multi-strategy TEMPR retrieval (semantic, keyword, entity graph, and temporal) to pull relevant past `world` facts and consolidated `observation` memories for that service and failure signature.
3. **Reflect (`POST /v1/default/banks/{bank_id}/reflect`):**
   - Synthesizes recurring root causes and highlights which remediations worked vs. failed across accumulated bank entries, always marked `is_verified_fact: false` with an unverified-synthesis disclaimer.

---

## Memory OFF vs. Memory ON Comparison

Running `POST /incidents/{id}/compare` executes two real Groq analyses on the exact same verified incident:

- **Memory OFF (`groq_stateless`):** Groq receives **only** the current incident's title, service, severity, status, and raw error description.
- **Memory ON (`hindsight_augmented`):** ROOTMIND first runs Hindsight `recall()` and `reflect()`, then passes those historical incidents and their `succeeded` / `failed` outcomes into the Groq prompt alongside the current incident.

In our live `[DEMO]` test on `payments-db` connection slot saturation (`96a44e1c-afba-4072-8087-e38283332c99`):
- **Memory OFF Step 1** suggested generic triage: *"Audit current connection usage and max_connections setting"*.
- **Memory ON Step 1** incorporated the recalled outcome from the earlier `[DEMO]` incident (`d2b713e6-3994-4882-a0eb-e769d7378802`) and immediately recommended: *"Reduce payments-worker SQLAlchemy pool_size to a safe value (e.g., 5)"*.

---

## Installation & Setup

### Prerequisites
- **Python 3.13+**
- **Node.js LTS** (tested with `v26.15.0` / `npm 11.21.3`)
- A **Groq API Key** (`gsk_...`)
- A **Hindsight Cloud API Key** (`hsk_...`) from Vectorize / Hindsight Cloud

### 1. Backend Setup
From the repository root (`RootMind/`):

```powershell
# Create and activate a virtual environment (if not already present)
python -m venv .venv
.\.venv\Scripts\activate.bat

# Install backend dependencies
python -m pip install -r backend\requirements.txt

# Create your local backend/.env from the template (never commit .env)
Copy-Item backend\.env.example backend\.env
```

*(Note for Windows environments with Application Control policies blocking native `.pyd` extensions: install pure-Python SQLAlchemy 2.0.x with `$env:DISABLE_SQLALCHEMY_CEXT = "1"; python -m pip install --force-reinstall --no-binary sqlalchemy "sqlalchemy>=2.0.35,<2.1.0"`.)*

Start the FastAPI backend:
```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Setup
Open a second terminal in `RootMind/`:

```powershell
cd frontend
npm install
npm run dev
```

*(Note: `frontend/package.json` includes an `overrides` entry mapping `rollup` to `@rollup/wasm-node` so Vite builds cleanly even if Windows Application Control blocks native `.node` binaries.)*

Open **http://127.0.0.1:5173/** in your browser.

---

## Environment Variables

### `backend/.env` (Backend-Only — Never Exposed to Frontend)

```env
APP_NAME=ROOTMIND API
APP_ENV=development
APP_VERSION=0.1.0
HOST=127.0.0.1
PORT=8000
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000

# Local persistent SQLite database by default.
# Set to a PostgreSQL URL (e.g. postgresql+psycopg://user:pass@localhost:5432/rootmind) when Postgres is configured.
DATABASE_URL=sqlite:///./rootmind.db

# Groq AI Configuration
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-120b
GROQ_TIMEOUT_SECONDS=30.0
GROQ_TEMPERATURE=0.2

# Hindsight Cloud Configuration
HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
HINDSIGHT_API_KEY=
HINDSIGHT_BANK_ID=rootmind-incidents
HINDSIGHT_TIMEOUT_SECONDS=30.0
```

### `frontend/.env` (Optional — Defaults to `http://127.0.0.1:8000`)

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Actual Test & Verification Results

All automated checks and live end-to-end API checks were run directly against the codebase:

- **Backend Automated Test Suite (`pytest -v` in `backend/`):** **19 passed in 8.61s**
  - `tests/test_endpoints.py` (7 passed): root/health endpoints, SQLite incident CRUD, outcome status lifecycle, validation/404 handling, SQLite engine restart persistence, and CORS preflight.
  - `tests/test_analysis.py` (7 passed): mocked Groq structured JSON parsing & persistence, missing-key `503`, unknown incident `404`, malformed JSON `502`, secret-safe auth errors, safe `/health` flags, and `NotFoundError` model fallback.
  - `tests/test_hindsight_memory.py` (5 passed): `retain` for incidents & `succeeded`/`failed` outcomes, `recall` / `reflect` / bank overview endpoints, verification that Memory OFF omits Hindsight context while Memory ON injects recalled context into Groq prompts, empty-bank Reflect safety, and non-blocking SQLite fallback on Hindsight errors.
- **Frontend TypeScript & Production Build (`npm run build` in `frontend/`):** **PASS** (`tsc -b && vite build`, `1642 modules transformed`, built in `9.06s`).
- **Live Hindsight Cloud + Groq Verification:**
  - `GET /health` → `200 OK` (`database_backend: "sqlite"`, `ai_configured: true`, `memory_configured: true`).
  - `[DEMO]` Incident 1 (`d2b713e6-3994-4882-a0eb-e769d7378802`) created, analyzed with Groq (`openai/gpt-oss-120b`), and simulated `succeeded` outcome retained in Hindsight Cloud (`memory_sync.synced: true`).
  - `[DEMO]` Incident 2 (`96a44e1c-afba-4072-8087-e38283332c99`) recalled `6` historical items including Incident 1's `PgBouncer` + `pool_size=5` fix, ran Memory OFF vs. Memory ON comparison (`200 OK`), and produced cross-incident `Reflect` insights (`200 OK`).

---

## Demonstration vs. Production Data Distinction

To maintain strict operational honesty, ROOTMIND clearly separates synthetic/demonstration data from real production telemetry:

- **UI Preview Samples (`SAMPLE-102`, `SAMPLE-103`, `SAMPLE-104`):** Static preview records in `frontend/src/data/sampleIncidents.ts` are explicitly badged **`Sample UI Preview`**. They are not stored in SQLite or retained in Hindsight Cloud.
- **Hackathon `[DEMO]` Incidents & Outcomes:** Demonstration incidents created during live testing carry explicit **`[DEMO]`** titles, **`[SIMULATED DEMO INCIDENT]`** descriptions, and **`[SIMULATED DEMO OUTCOME]`** resolution notes.
- **Real Backend Records:** Newly submitted incidents from the dashboard or API are stored in `backend/rootmind.db` (ignored by Git), badged **`Backend Logged`**, and retained in your configured Hindsight Cloud bank.

---

## Hackathon Demo Instructions

1. Start both servers (`uvicorn` on `:8000` and `npm run dev` on `:5173`) and open **http://127.0.0.1:5173/**.
2. Confirm the top badge displays **FastAPI Online (sqlite) · Groq AI · Hindsight (rootmind-incidents)**.
3. Submit a `[DEMO]` incident (or select the existing `[DEMO] Payments DB connection slot saturation after worker autoscaling` record in **Incident History**).
4. Show **Verified Incident Facts** separated from **AI-Generated Hypotheses (Unverified)** in **AI Root Cause Analysis**.
5. Click **Recall Memories** in **Historical Memory (Hindsight)** to display the recalled resolution from the earlier `payments-db` incident.
6. Switch to **Memory Compare** and click **Compare Memory OFF vs ON** to show how Hindsight changes Step 1 from generic inspection to the previously successful `pool_size` fix.
7. Open **Hindsight Memory**, click a preset prompt, click **Generate Reflect Insights**, and browse the retained entries in **Hindsight Bank Explorer**.
8. Return to **AI & Memory View** and highlight the **Resolution Outcome Feedback** buttons (**Mark Fix Succeeded** / **Partially Worked** / **Mark Fix Failed**), which feed new outcomes back into Hindsight Cloud.

---

## Known Limitations & Future Scope

### Known Limitations
- **Local SQLite Default:** Configured for zero-setup hackathon reliability via `sqlite:///./rootmind.db`; switching to PostgreSQL in production requires setting `DATABASE_URL` and running schema migrations (Alembic).
- **Hindsight Cloud Async Indexing Latency:** Hindsight Cloud processes `retain` extractions asynchronously in the background, so a brand-new incident or outcome typically takes several seconds before appearing in `recall` or `reflect`.
- **Reflect `based_on_count` Metadata:** With `budget="low"`, Hindsight Cloud returned synthesized narrative text while `based_on` was empty (`based_on_count: 0`).
- **Prototype Scope:** Single-tenant (`rootmind-incidents` shared bank), no user authentication/RBAC yet, and no automated command execution (intentional safety constraint).

### Future Scope
- **Incident Analytics & Trends Dashboard:** MTTR reduction tracking, service recurrence heatmaps, and fix success-rate charts.
- **PostgreSQL + Alembic Migrations:** Production multi-worker database deployment.
- **Per-Service / Per-Environment Banks & Mental Models:** Dedicated Hindsight mental models summarizing known runbooks and failure signatures per microservice.
- **Observability Webhooks:** Read-only ingestion adapters for Sentry, Datadog, PagerDuty, and Prometheus Alertmanager.

