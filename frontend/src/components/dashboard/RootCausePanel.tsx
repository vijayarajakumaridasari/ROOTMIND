import { useEffect, useState } from "react";
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle,
  Database,
  FileText,
  Loader2,
  Sparkles,
} from "lucide-react";
import type { ConfidenceLevel, DashboardIncident } from "../../types/incident";
import { InfoPill, OriginBadge, SeverityBadge, StatusBadge } from "../ui/Badge";
import { PanelCard } from "../ui/PanelCard";

interface RootCausePanelProps {
  incident: DashboardIncident;
  onAnalyzeIncident: (incidentId: string, memoryEnabled: boolean) => Promise<void>;
  aiConfigured?: boolean;
  memoryConfigured?: boolean;
}

const CONFIDENCE_STYLES: Record<ConfidenceLevel, string> = {
  high: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  medium: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  low: "border-rose-500/40 bg-rose-500/15 text-rose-300",
};

export function RootCausePanel({
  incident,
  onAnalyzeIncident,
  aiConfigured,
  memoryConfigured,
}: RootCausePanelProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [useMemory, setUseMemory] = useState<boolean>(memoryConfigured ?? true);

  useEffect(() => {
    setAnalysisError(null);
    setAnalyzing(false);
  }, [incident.id]);

  useEffect(() => {
    if (typeof memoryConfigured === "boolean") {
      setUseMemory(memoryConfigured);
    }
  }, [memoryConfigured]);

  const handleAnalyzeClick = async () => {
    setAnalysisError(null);
    setAnalyzing(true);
    try {
      await onAnalyzeIncident(incident.id, useMemory);
    } catch (error) {
      setAnalysisError(
        error instanceof Error
          ? error.message
          : "Groq AI analysis request failed.",
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const liveAnalysis = incident.latestAnalysis?.ai_analysis;

  return (
    <PanelCard
      title="AI Root Cause Analysis"
      subtitle="Strict separation between verified incident facts and AI hypotheses"
      accent="purple"
      badge={
        <div className="flex flex-wrap items-center gap-2">
          <InfoPill tone="purple">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {incident.origin === "backend"
              ? aiConfigured === false
                ? "Groq Key Unset"
                : "Groq AI Ready"
              : "Sample Layout"}
          </InfoPill>
          {incident.origin === "backend" ? (
            <>
              <button
                type="button"
                aria-pressed={useMemory}
                onClick={() => setUseMemory((prev) => !prev)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-blue-400 ${
                  useMemory
                    ? "border-blue-500/45 bg-blue-500/15 text-blue-200"
                    : "border-slate-700 bg-slate-900 text-slate-400"
                }`}
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                {useMemory ? "Memory ON" : "Memory OFF"}
              </button>
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleAnalyzeClick()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-blue-500 hover:to-purple-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-purple-400"
              >
                {analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {analyzing
                  ? "Analyzing..."
                  : liveAnalysis
                    ? "Re-analyze"
                    : "Analyze with Groq AI"}
              </button>
            </>
          ) : null}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Verified Facts Block */}
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <CheckCircle className="h-4 w-4" aria-hidden="true" />
              Verified Incident Facts
            </div>
            <OriginBadge origin={incident.origin} />
          </div>

          <h3 className="text-sm font-semibold text-white">{incident.title}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs text-blue-300">
              {incident.service}
            </code>
            <SeverityBadge severity={incident.severity} />
            <StatusBadge status={incident.status} />
          </div>

          <div className="mt-3 rounded-lg border border-slate-800 bg-[#060913] p-3">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Raw Error Log / Telemetry
            </div>
            <p className="font-mono text-xs leading-relaxed text-slate-300">
              {incident.description}
            </p>
          </div>
        </div>

        {/* AI Hypothesis Slot */}
        <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-300">
              <BrainCircuit className="h-4 w-4" aria-hidden="true" />
              AI-Generated Hypotheses (Unverified)
            </div>
            {liveAnalysis ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded border border-blue-500/30 bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-200">
                  {liveAnalysis.analysis_mode === "hindsight_augmented"
                    ? `Memory ON (${liveAnalysis.recalled_memories_count ?? 0} recalled)`
                    : "Memory OFF (Stateless)"}
                </span>
                <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                  {liveAnalysis.model_name}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${CONFIDENCE_STYLES[liveAnalysis.confidence_level]}`}
                >
                  {liveAnalysis.confidence_level} confidence
                </span>
              </div>
            ) : (
              <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                {incident.sampleAnalysis
                  ? incident.sampleAnalysis.confidenceLabel
                  : "Not Analyzed Yet"}
              </span>
            )}
          </div>

          {analysisError ? (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{analysisError}</span>
            </div>
          ) : null}

          {liveAnalysis ? (
            <div className="space-y-3.5 text-sm text-slate-200">
              <p className="rounded-lg border border-purple-500/20 bg-slate-950/60 px-3 py-2 text-[11px] text-purple-200">
                {liveAnalysis.disclaimer}
              </p>

              <div className="space-y-2.5">
                {liveAnalysis.root_cause_hypotheses.map((item, idx) => (
                  <div
                    key={`${item.affected_component}-${idx}`}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                  >
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-blue-300">
                        {item.affected_component}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${CONFIDENCE_STYLES[item.likelihood]}`}
                      >
                        {item.likelihood} likelihood
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-200">
                      {item.hypothesis}
                    </p>
                  </div>
                ))}
              </div>

              <div>
                <p className="mb-1 text-xs font-medium text-slate-300">
                  Supporting Evidence:
                </p>
                <ul className="list-inside list-disc space-y-1 text-xs text-slate-400">
                  {liveAnalysis.supporting_evidence.map((ev) => (
                    <li key={ev}>{ev}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 p-3 text-xs text-slate-400">
                <span className="font-medium text-slate-300">
                  Confidence Rationale:{" "}
                </span>
                {liveAnalysis.confidence_rationale}
              </div>
            </div>
          ) : incident.sampleAnalysis ? (
            <div className="space-y-3 text-sm text-slate-200">
              <p className="leading-relaxed">
                {incident.sampleAnalysis.hypothesis}
              </p>
              <div className="text-xs text-slate-400">
                <span className="font-medium text-slate-300">
                  Target Component:{" "}
                </span>
                {incident.sampleAnalysis.affectedLayer}
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-slate-300">
                  Referenced Evidence (Preview):
                </p>
                <ul className="list-inside list-disc space-y-1 text-xs text-slate-400">
                  {incident.sampleAnalysis.evidenceUsed.map((ev) => (
                    <li key={ev}>{ev}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/50 p-4 text-xs leading-relaxed text-slate-400">
              No Groq analysis has been generated for this persisted incident yet.
              Toggle <strong className="text-slate-200">Memory ON / OFF</strong>{" "}
              and click <strong className="text-slate-200">Analyze with Groq AI</strong>{" "}
              to run backend root-cause analysis.
            </div>
          )}
        </div>
      </div>
    </PanelCard>
  );
}
