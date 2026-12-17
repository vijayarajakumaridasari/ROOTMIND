import { useEffect, useState } from "react";
import { AlertCircle, Database, GitBranch, Loader2, RefreshCw } from "lucide-react";
import type { DashboardIncident } from "../../types/incident";
import { InfoPill, OutcomeBadge } from "../ui/Badge";
import { PanelCard } from "../ui/PanelCard";

interface HistoricalMemoryPanelProps {
  incident: DashboardIncident;
  onRecallIncidentMemories: (incidentId: string) => Promise<void>;
  memoryConfigured?: boolean;
}

function outcomeTagBadge(tags: string[]) {
  if (tags.includes("outcome:succeeded")) {
    return <OutcomeBadge outcome="succeeded" />;
  }
  if (tags.includes("outcome:failed")) {
    return <OutcomeBadge outcome="failed" />;
  }
  if (tags.includes("outcome:partially_worked")) {
    return <OutcomeBadge outcome="partially_worked" />;
  }
  return null;
}

export function HistoricalMemoryPanel({
  incident,
  onRecallIncidentMemories,
  memoryConfigured,
}: HistoricalMemoryPanelProps) {
  const [recalling, setRecalling] = useState(false);
  const [recallError, setRecallError] = useState<string | null>(null);

  useEffect(() => {
    setRecallError(null);
    setRecalling(false);
  }, [incident.id]);

  const handleRecall = async () => {
    setRecallError(null);
    setRecalling(true);
    try {
      await onRecallIncidentMemories(incident.id);
    } catch (error) {
      setRecallError(
        error instanceof Error
          ? error.message
          : "Unable to recall memories from Hindsight.",
      );
    } finally {
      setRecalling(false);
    }
  };

  const liveMemories =
    incident.recalledMemories ??
    incident.latestAnalysis?.ai_analysis.recalled_memories ??
    null;
  const sampleMemories = incident.sampleMemories ?? [];

  return (
    <PanelCard
      title="Historical Memory (Hindsight)"
      subtitle="TEMPR semantic, entity, keyword & temporal recall from Hindsight Cloud"
      accent="blue"
      badge={
        <div className="flex flex-wrap items-center gap-2">
          <InfoPill tone="blue">
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            {incident.origin === "backend"
              ? memoryConfigured === false
                ? "Hindsight Unconfigured"
                : "Hindsight Cloud"
              : "Sample Preview"}
          </InfoPill>
          {incident.origin === "backend" ? (
            <button
              type="button"
              disabled={recalling}
              onClick={() => void handleRecall()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-200 transition hover:bg-blue-500/25 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-400"
            >
              {recalling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {recalling ? "Recalling..." : "Recall Memories"}
            </button>
          ) : null}
        </div>
      }
    >
      {recallError ? (
        <div
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{recallError}</span>
        </div>
      ) : null}

      {incident.origin === "backend" ? (
        liveMemories && liveMemories.length > 0 ? (
          <div className="space-y-3">
            {liveMemories.map((mem) => (
              <article
                key={mem.id}
                className="rounded-xl border border-slate-800 bg-slate-950/65 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-blue-500/35 bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium capitalize text-blue-300">
                      {mem.memory_type}
                    </span>
                    {mem.context ? (
                      <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                        {mem.context}
                      </span>
                    ) : null}
                    {mem.occurred_at ? (
                      <span className="text-[11px] text-slate-500">
                        {new Date(mem.occurred_at).toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                  {outcomeTagBadge(mem.tags)}
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-slate-200">
                  {mem.text}
                </p>

                {mem.tags.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {mem.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4 text-xs leading-relaxed text-slate-400">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              <GitBranch className="h-4 w-4 text-blue-400" aria-hidden="true" />
              {liveMemories === null
                ? "Ready to Recall from Hindsight Cloud"
                : "No Matching Memories Found Yet"}
            </div>
            <p>
              {liveMemories === null
                ? "Click Recall Memories above (or run Analyze with Memory ON) to retrieve similar incidents and outcomes from your Hindsight bank."
                : "Hindsight returned 0 historical matches for this query. As you log incidents and record succeeded or failed fix outcomes, recalled memories will appear here."}
            </p>
          </div>
        )
      ) : sampleMemories.length > 0 ? (
        <div className="space-y-3">
          {sampleMemories.map((memory) => (
            <article
              key={memory.id}
              className="rounded-xl border border-slate-800 bg-slate-950/65 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-blue-300">
                    {memory.incidentRef}
                  </span>
                  <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                    {memory.hindsightLayer}
                  </span>
                  <span className="text-[11px] text-purple-300">
                    {memory.similarity}
                  </span>
                </div>
                <OutcomeBadge outcome={memory.pastOutcome} />
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                {memory.summary}
              </p>

              <div className="mt-3 rounded-lg border border-slate-800/90 bg-slate-900/60 px-3 py-2 text-xs">
                <span className="font-medium text-slate-400">
                  Recorded Action:{" "}
                </span>
                <span className="text-slate-200">{memory.pastFix}</span>
                <span className="ml-2 text-[11px] text-slate-500">
                  ({memory.occurredAt})
                </span>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </PanelCard>
  );
}
