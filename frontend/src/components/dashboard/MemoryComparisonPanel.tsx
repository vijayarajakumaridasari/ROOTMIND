import { useEffect, useState } from "react";
import {
  AlertCircle,
  BrainCircuit,
  Database,
  GitCompare,
  Loader2,
  Sparkles,
} from "lucide-react";
import type {
  DashboardIncident,
  IncidentAnalysisResponse,
} from "../../types/incident";
import { InfoPill } from "../ui/Badge";
import { PanelCard } from "../ui/PanelCard";

interface MemoryComparisonPanelProps {
  incident: DashboardIncident;
  onRunComparison: (incidentId: string) => Promise<void>;
}

function AnalysisColumn({
  title,
  badgeText,
  tone,
  analysis,
}: {
  title: string;
  badgeText: string;
  tone: "neutral" | "blue";
  analysis: IncidentAnalysisResponse;
}) {
  const details = analysis.ai_analysis;
  const borderClass =
    tone === "blue"
      ? "border-blue-500/35 bg-blue-500/5"
      : "border-slate-700/80 bg-slate-950/60";

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${borderClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        <InfoPill tone={tone}>{badgeText}</InfoPill>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
        <span>
          Model: <strong className="text-slate-200">{details.model_name}</strong>
        </span>
        <span>·</span>
        <span>
          Confidence:{" "}
          <strong className="capitalize text-slate-200">
            {details.confidence_level}
          </strong>
        </span>
        <span>·</span>
        <span>
          Memories used:{" "}
          <strong className="text-slate-200">
            {details.recalled_memories_count ?? 0}
          </strong>
        </span>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Root Cause Hypotheses
        </p>
        <div className="space-y-2">
          {details.root_cause_hypotheses.map((h, i) => (
            <div
              key={`${h.affected_component}-${i}`}
              className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-xs"
            >
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-mono text-blue-300">
                  {h.affected_component}
                </span>
                <span className="uppercase text-purple-300">
                  {h.likelihood}
                </span>
              </div>
              <p className="text-slate-200">{h.hypothesis}</p>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Supporting Evidence
        </p>
        <ul className="list-inside list-disc space-y-1 text-xs text-slate-400">
          {details.supporting_evidence.map((ev) => (
            <li key={ev}>{ev}</li>
          ))}
        </ul>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Recommended Read-Only Remediations
        </p>
        <ol className="space-y-1.5 text-xs text-slate-300">
          {details.recommended_remediations.map((step, idx) => (
            <li
              key={`${step.step_title}-${idx}`}
              className="rounded-lg border border-slate-800/80 bg-slate-900/60 px-2.5 py-2"
            >
              <span className="font-medium text-white">
                {idx + 1}. {step.step_title}
              </span>
              <span className="ml-1.5 text-[11px] text-slate-400">
                ({step.risk_level} risk)
              </span>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {step.rationale}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function MemoryComparisonPanel({
  incident,
  onRunComparison,
}: MemoryComparisonPanelProps) {
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setComparing(false);
  }, [incident.id]);

  const handleCompare = async () => {
    setError(null);
    setComparing(true);
    try {
      await onRunComparison(incident.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to run Memory OFF vs Memory ON comparison.",
      );
    } finally {
      setComparing(false);
    }
  };

  const comparison = incident.latestComparison;

  return (
    <PanelCard
      title="Memory OFF vs Memory ON Comparison"
      subtitle="Side-by-side Groq analysis without Hindsight vs augmented with recalled Hindsight history"
      accent="purple"
      badge={
        incident.origin === "backend" ? (
          <button
            type="button"
            disabled={comparing}
            onClick={() => void handleCompare()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-blue-500 hover:to-purple-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-purple-400"
          >
            {comparing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {comparing ? "Running Comparison..." : "Compare Memory OFF vs ON"}
          </button>
        ) : (
          <InfoPill tone="purple">Select a Backend Incident</InfoPill>
        )
      }
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {incident.origin !== "backend" ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4 text-xs text-slate-400">
          Sample UI preview entries are not compared against Hindsight Cloud.
          Select or submit a <strong className="text-slate-200">Backend Logged</strong>{" "}
          incident in Incident History to run a real Memory OFF vs. Memory ON comparison.
        </div>
      ) : comparison ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3.5 text-xs text-blue-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{comparison.diff.comparison_note}</span>
              <span className="font-mono text-[11px] text-blue-300">
                Recalled: {comparison.diff.memories_retrieved_count} · OFF steps:{" "}
                {comparison.diff.memory_off_remediations_count} · ON steps:{" "}
                {comparison.diff.memory_on_remediations_count}
              </span>
            </div>
            {comparison.reflect_insight ? (
              <p className="mt-2 border-t border-blue-500/20 pt-2 text-[11px] text-slate-200">
                <strong className="text-purple-300">Hindsight Reflect Context: </strong>
                {comparison.reflect_insight.insight_text}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AnalysisColumn
              title="Memory OFF (Stateless Groq)"
              badgeText="Current Logs Only"
              tone="neutral"
              analysis={comparison.memory_off}
            />
            <AnalysisColumn
              title="Memory ON (Groq + Hindsight)"
              badgeText={`${comparison.diff.memories_retrieved_count} Memories Injected`}
              tone="blue"
              analysis={comparison.memory_on}
            />
          </div>

          {comparison.recalled_memories.length > 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-300">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                Recalled Historical Evidence Passed to Memory ON
              </div>
              <ul className="space-y-1.5 text-xs text-slate-300">
                {comparison.recalled_memories.map((m) => (
                  <li key={m.id} className="rounded border border-slate-800/80 bg-slate-900/50 px-3 py-2">
                    <span className="mr-2 font-mono text-[10px] uppercase text-blue-300">
                      [{m.memory_type}]
                    </span>
                    {m.text}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-5 text-xs leading-relaxed text-slate-400">
          <div className="mb-1.5 flex items-center gap-2 font-medium text-slate-200">
            <Sparkles className="h-4 w-4 text-purple-400" aria-hidden="true" />
            <BrainCircuit className="h-4 w-4 text-blue-400" aria-hidden="true" />
            Run an Apples-to-Apples Memory Comparison
          </div>
          Click <strong className="text-slate-200">Compare Memory OFF vs ON</strong>{" "}
          above to run Groq twice on <strong className="text-slate-200">{incident.title}</strong>:
          once stateless (current incident only) and once augmented with real Hindsight{" "}
          <code className="text-blue-300">recall()</code> and{" "}
          <code className="text-purple-300">reflect()</code> context.
        </div>
      )}
    </PanelCard>
  );
}

