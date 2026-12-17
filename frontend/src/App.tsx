import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  analyzeIncident,
  ApiClientError,
  checkBackendHealth,
  compareIncidentMemory,
  createIncident,
  fetchIncidentAnalyses,
  fetchIncidentMemories,
  fetchIncidents,
  updateIncidentOutcome,
} from "./api/client";
import { HindsightMemorySection } from "./components/dashboard/HindsightMemorySection";
import { HistoricalMemoryPanel } from "./components/dashboard/HistoricalMemoryPanel";
import { IncidentForm } from "./components/dashboard/IncidentForm";
import { IncidentHistoryTable } from "./components/dashboard/IncidentHistoryTable";
import { MemoryComparisonPanel } from "./components/dashboard/MemoryComparisonPanel";
import { RecommendationsPanel } from "./components/dashboard/RecommendationsPanel";
import { RootCausePanel } from "./components/dashboard/RootCausePanel";
import { StatsOverview } from "./components/dashboard/StatsOverview";
import { Sidebar } from "./components/layout/Sidebar";
import { InfoPill } from "./components/ui/Badge";
import { SAMPLE_INCIDENTS } from "./data/sampleIncidents";
import type {
  DashboardIncident,
  HealthResponse,
  IncidentCreatePayload,
  IncidentResponse,
  NavSection,
  OutcomeFeedback,
} from "./types/incident";

function mapBackendIncident(item: IncidentResponse): DashboardIncident {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    severity: item.severity,
    service: item.service,
    status: item.status,
    createdAt: item.created_at,
    origin: "backend",
    recordedOutcome: item.outcome ?? undefined,
    outcomeUpdatedAt: item.outcome_updated_at ?? null,
  };
}

export function App() {
  const [incidents, setIncidents] = useState<DashboardIncident[]>(SAMPLE_INCIDENTS);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>(
    SAMPLE_INCIDENTS[0].id,
  );
  const [activeSection, setActiveSection] = useState<NavSection>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<
    "checking" | "online" | "offline"
  >("checking");
  const [backendHealth, setBackendHealth] = useState<HealthResponse | null>(null);
  const [historyLoadError, setHistoryLoadError] = useState<string | null>(null);
  const initialSelectionSynced = useRef(false);

  const verifyAndSyncBackend = useCallback(async () => {
    setBackendStatus((prev) => (prev === "online" ? "online" : "checking"));
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const health = await checkBackendHealth(controller.signal);
      if (health.status !== "ok") {
        setBackendStatus("offline");
        setBackendHealth(null);
        return;
      }
      setBackendStatus("online");
      setBackendHealth(health);

      const saved = await fetchIncidents(controller.signal);
      const mappedBackend = saved.map(mapBackendIncident);
      setHistoryLoadError(null);
      setIncidents((prev) => {
        const existingState = new Map(
          prev
            .filter((item) => item.origin === "backend")
            .map((item) => [
              item.id,
              {
                latestAnalysis: item.latestAnalysis ?? null,
                recalledMemories: item.recalledMemories ?? null,
                latestComparison: item.latestComparison ?? null,
              },
            ]),
        );
        const mergedBackend = mappedBackend.map((item) => {
          const prevExtras = existingState.get(item.id);
          return {
            ...item,
            latestAnalysis: prevExtras?.latestAnalysis ?? null,
            recalledMemories: prevExtras?.recalledMemories ?? null,
            latestComparison: prevExtras?.latestComparison ?? null,
          };
        });
        const previewItems = prev.filter(
          (item) => item.origin === "sample_preview",
        );
        return [
          ...mergedBackend,
          ...(previewItems.length > 0 ? previewItems : SAMPLE_INCIDENTS),
        ];
      });
      if (!initialSelectionSynced.current && mappedBackend.length > 0) {
        initialSelectionSynced.current = true;
        setSelectedIncidentId(mappedBackend[0].id);
      } else {
        initialSelectionSynced.current = true;
      }
    } catch (error) {
      if (error instanceof ApiClientError) {
        setHistoryLoadError(error.message);
      } else {
        setBackendStatus("offline");
        setBackendHealth(null);
      }
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    void verifyAndSyncBackend();
    const intervalId = window.setInterval(() => {
      void verifyAndSyncBackend();
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, [verifyAndSyncBackend]);

  const selectedIncident =
    incidents.find((item) => item.id === selectedIncidentId) ?? incidents[0];

  // Hydrate persisted Groq analysis when a backend incident is selected.
  useEffect(() => {
    if (
      !selectedIncident ||
      selectedIncident.origin !== "backend" ||
      (selectedIncident.latestAnalysis !== null &&
        selectedIncident.latestAnalysis !== undefined)
    ) {
      return;
    }

    const controller = new AbortController();
    void fetchIncidentAnalyses(selectedIncident.id, controller.signal)
      .then((analyses) => {
        if (analyses.length > 0) {
          setIncidents((prev) =>
            prev.map((item) =>
              item.id === selectedIncident.id
                ? {
                    ...item,
                    latestAnalysis: analyses[0],
                    recalledMemories:
                      item.recalledMemories ??
                      analyses[0].ai_analysis.recalled_memories ??
                      null,
                  }
                : item,
            ),
          );
        }
      })
      .catch(() => {
        // Ignore transient cancellation; user can trigger analysis manually.
      });

    return () => controller.abort();
  }, [selectedIncident?.id, selectedIncident?.origin]);

  const handleSubmitIncident = async (payload: IncidentCreatePayload) => {
    try {
      const created = await createIncident(payload);
      const newItem: DashboardIncident = {
        ...mapBackendIncident(created),
        latestAnalysis: null,
        recalledMemories: null,
        latestComparison: null,
      };
      setIncidents((prev) => [newItem, ...prev]);
      setSelectedIncidentId(newItem.id);
      setBackendStatus("online");
      setHistoryLoadError(null);
    } catch (error) {
      if (!(error instanceof ApiClientError)) {
        setBackendStatus("offline");
        setBackendHealth(null);
      }
      throw error;
    }
  };

  const handleAnalyzeIncident = async (
    incidentId: string,
    memoryEnabled: boolean,
  ) => {
    try {
      const result = await analyzeIncident(incidentId, memoryEnabled);
      setIncidents((prev) =>
        prev.map((item) =>
          item.id === incidentId
            ? {
                ...item,
                latestAnalysis: result,
                recalledMemories:
                  result.ai_analysis.recalled_memories ?? item.recalledMemories ?? null,
              }
            : item,
        ),
      );
      setBackendStatus("online");
    } catch (error) {
      if (!(error instanceof ApiClientError)) {
        setBackendStatus("offline");
        setBackendHealth(null);
      }
      throw error;
    }
  };

  const handleRecallIncidentMemories = async (incidentId: string) => {
    try {
      const recallResp = await fetchIncidentMemories(incidentId);
      setIncidents((prev) =>
        prev.map((item) =>
          item.id === incidentId
            ? { ...item, recalledMemories: recallResp.results }
            : item,
        ),
      );
      setBackendStatus("online");
    } catch (error) {
      if (!(error instanceof ApiClientError)) {
        setBackendStatus("offline");
        setBackendHealth(null);
      }
      throw error;
    }
  };

  const handleRunComparison = async (incidentId: string) => {
    try {
      const comparison = await compareIncidentMemory(incidentId);
      setIncidents((prev) =>
        prev.map((item) =>
          item.id === incidentId
            ? {
                ...item,
                latestComparison: comparison,
                latestAnalysis: comparison.memory_on,
                recalledMemories: comparison.recalled_memories,
              }
            : item,
        ),
      );
      setBackendStatus("online");
    } catch (error) {
      if (!(error instanceof ApiClientError)) {
        setBackendStatus("offline");
        setBackendHealth(null);
      }
      throw error;
    }
  };

  const handleRecordOutcome = async (
    incidentId: string,
    outcome: OutcomeFeedback,
  ) => {
    const target = incidents.find((item) => item.id === incidentId);
    if (!target) {
      throw new Error("Incident could not be found.");
    }

    if (target.origin === "backend") {
      try {
        const updated = await updateIncidentOutcome(incidentId, { outcome });
        const mapped = mapBackendIncident(updated);
        setIncidents((prev) =>
          prev.map((item) =>
            item.id === incidentId
              ? {
                  ...mapped,
                  latestAnalysis: item.latestAnalysis ?? null,
                  recalledMemories: item.recalledMemories ?? null,
                  latestComparison: item.latestComparison ?? null,
                }
              : item,
          ),
        );
        setBackendStatus("online");
        return;
      } catch (error) {
        if (!(error instanceof ApiClientError)) {
          setBackendStatus("offline");
          setBackendHealth(null);
        }
        throw error;
      }
    }

    setIncidents((prev) =>
      prev.map((item) =>
        item.id === incidentId
          ? {
              ...item,
              recordedOutcome: outcome,
              status: outcome === "succeeded" ? "resolved" : "investigating",
            }
          : item,
      ),
    );
  };

  const showOverviewOrAll = activeSection === "overview";

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 lg:flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        backendStatus={backendStatus}
        healthEnvironment={backendHealth?.environment}
        databaseBackend={backendHealth?.database_backend}
        aiConfigured={backendHealth?.ai_configured}
        memoryConfigured={backendHealth?.memory_configured}
        onRetryHealth={() => void verifyAndSyncBackend()}
        mobileOpen={mobileOpen}
        onToggleMobile={() => setMobileOpen((open) => !open)}
      />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* Top Page Header */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Incident Response Command Center
                </h1>
                {backendStatus === "online" ? (
                  <InfoPill tone="blue">
                    FastAPI Online ({backendHealth?.database_backend ?? "sqlite"}) ·{" "}
                    {backendHealth?.ai_configured ? "Groq AI" : "Groq Unset"} ·{" "}
                    {backendHealth?.memory_configured
                      ? `Hindsight (${backendHealth.memory_bank_id ?? "rootmind-incidents"})`
                      : "Hindsight Unset"}
                  </InfoPill>
                ) : backendStatus === "checking" ? (
                  <InfoPill tone="neutral">
                    Checking Backend Health · Sample Previews Included
                  </InfoPill>
                ) : (
                  <InfoPill tone="neutral">
                    Backend Offline · Sample Previews Only
                  </InfoPill>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-400">
                Log verified failures, recall historical outcomes via Hindsight
                Cloud, compare Memory OFF vs ON with Groq, and track resolutions.
              </p>
            </div>
          </header>

          {historyLoadError ? (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>
                Unable to load saved incident history from backend: {historyLoadError}
              </span>
            </div>
          ) : null}

          {/* Statistics Overview */}
          {showOverviewOrAll ? (
            <StatsOverview
              incidents={incidents}
              backendStatus={backendStatus}
            />
          ) : null}

          {/* Submission Form & History Grid */}
          {(showOverviewOrAll ||
            activeSection === "new-incident" ||
            activeSection === "history") && (
            <div
              className={`grid grid-cols-1 gap-6 ${
                showOverviewOrAll ? "xl:grid-cols-12" : ""
              }`}
            >
              {(showOverviewOrAll || activeSection === "new-incident") && (
                <div className={showOverviewOrAll ? "xl:col-span-5" : ""}>
                  <IncidentForm
                    onSubmitIncident={handleSubmitIncident}
                    backendStatus={backendStatus}
                  />
                </div>
              )}

              {(showOverviewOrAll || activeSection === "history") && (
                <div className={showOverviewOrAll ? "xl:col-span-7" : ""}>
                  <IncidentHistoryTable
                    incidents={incidents}
                    selectedIncidentId={selectedIncident.id}
                    onSelectIncident={(id) => {
                      setSelectedIncidentId(id);
                      if (activeSection === "history") {
                        setActiveSection("analysis");
                      }
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* AI Root Cause + Historical Memory + Recommendations */}
          {(showOverviewOrAll || activeSection === "analysis") && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <RootCausePanel
                  incident={selectedIncident}
                  onAnalyzeIncident={handleAnalyzeIncident}
                  aiConfigured={backendHealth?.ai_configured}
                  memoryConfigured={backendHealth?.memory_configured}
                />
                <HistoricalMemoryPanel
                  incident={selectedIncident}
                  onRecallIncidentMemories={handleRecallIncidentMemories}
                  memoryConfigured={backendHealth?.memory_configured}
                />
              </div>
              <RecommendationsPanel
                incident={selectedIncident}
                onRecordOutcome={handleRecordOutcome}
              />
            </div>
          )}

          {/* Memory OFF vs Memory ON Comparison */}
          {(showOverviewOrAll || activeSection === "compare") && (
            <MemoryComparisonPanel
              incident={selectedIncident}
              onRunComparison={handleRunComparison}
            />
          )}

          {/* Hindsight Memory Bank, Recall & Reflect */}
          {(showOverviewOrAll || activeSection === "memory") && (
            <HindsightMemorySection
              memoryConfigured={backendHealth?.memory_configured}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
