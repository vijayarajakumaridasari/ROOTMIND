import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BrainCircuit,
  Database,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import {
  fetchMemoryOverview,
  queryMemoryRecall,
  queryMemoryReflect,
} from "../../api/client";
import type {
  MemoryBankOverviewResponse,
  RecalledMemoryItem,
  ReflectInsightResponse,
} from "../../types/incident";
import { InfoPill, OutcomeBadge } from "../ui/Badge";
import { PanelCard } from "../ui/PanelCard";

interface HindsightMemorySectionProps {
  memoryConfigured?: boolean;
}

const REFLECT_PRESETS = [
  "What recurring root causes and succeeded vs failed remediations appear across stored incidents?",
  "Which remediation actions failed and should be avoided in future database or API incidents?",
];

export function HindsightMemorySection({
  memoryConfigured,
}: HindsightMemorySectionProps) {
  const recallInputId = useId();
  const reflectInputId = useId();

  const [overview, setOverview] = useState<MemoryBankOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [recallQuery, setRecallQuery] = useState("");
  const [recalling, setRecalling] = useState(false);
  const [recallResults, setRecallResults] = useState<RecalledMemoryItem[] | null>(null);
  const [recallError, setRecallError] = useState<string | null>(null);

  const [reflectQuery, setReflectQuery] = useState(REFLECT_PRESETS[0]);
  const [reflecting, setReflecting] = useState(false);
  const [reflectResult, setReflectResult] = useState<ReflectInsightResponse | null>(null);
  const [reflectError, setReflectError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setOverviewError(null);
    setLoadingOverview(true);
    try {
      const data = await fetchMemoryOverview();
      setOverview(data);
    } catch (err) {
      setOverviewError(
        err instanceof Error
          ? err.message
          : "Unable to load Hindsight memory overview.",
      );
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (memoryConfigured !== false) {
      void loadOverview();
    }
  }, [loadOverview, memoryConfigured]);

  const handleRecallSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (recallQuery.trim().length < 2) {
      setRecallError("Enter at least 2 characters to search Hindsight.");
      return;
    }
    setRecallError(null);
    setRecalling(true);
    try {
      const res = await queryMemoryRecall(recallQuery.trim(), 8);
      setRecallResults(res.results);
    } catch (err) {
      setRecallError(
        err instanceof Error ? err.message : "Hindsight recall failed.",
      );
    } finally {
      setRecalling(false);
    }
  };

  const handleReflectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (reflectQuery.trim().length < 3) {
      setReflectError("Enter a question (min 3 characters) for Hindsight Reflect.");
      return;
    }
    setReflectError(null);
    setReflecting(true);
    try {
      const res = await queryMemoryReflect(reflectQuery.trim());
      setReflectResult(res);
    } catch (err) {
      setReflectError(
        err instanceof Error ? err.message : "Hindsight reflect failed.",
      );
    } finally {
      setReflecting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Live Semantic Recall */}
        <PanelCard
          title="Hindsight Semantic Recall"
          subtitle="Search retained incidents, root causes, and outcomes across your bank"
          accent="blue"
          badge={<InfoPill tone="blue">TEMPR Retrieval</InfoPill>}
        >
          <search>
            <form onSubmit={(e) => void handleRecallSubmit(e)} className="space-y-3">
              <label htmlFor={recallInputId} className="block text-xs font-medium text-slate-300">
                Recall Query
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id={recallInputId}
                    type="search"
                    value={recallQuery}
                    onChange={(e) => setRecallQuery(e.target.value)}
                    placeholder="e.g., PostgreSQL connection pool exhausted or orders-db"
                    className="min-h-11 w-full rounded-xl border border-slate-700/80 bg-slate-950/70 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={recalling}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-blue-400"
                >
                  {recalling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Recall
                </button>
              </div>
            </form>
          </search>

          {recallError ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{recallError}</span>
            </div>
          ) : null}

          {recallResults !== null ? (
            <div className="mt-4 space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {recallResults.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-400">
                  No matching memories returned from Hindsight for that query.
                </p>
              ) : (
                recallResults.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-blue-300">
                        {item.memory_type}
                      </span>
                      {item.tags.includes("outcome:succeeded") ? (
                        <OutcomeBadge outcome="succeeded" />
                      ) : item.tags.includes("outcome:failed") ? (
                        <OutcomeBadge outcome="failed" />
                      ) : null}
                    </div>
                    <p className="leading-relaxed text-slate-200">{item.text}</p>
                  </article>
                ))
              )}
            </div>
          ) : null}
        </PanelCard>

        {/* Hindsight Reflect Insights */}
        <PanelCard
          title="Hindsight Reflect Insights"
          subtitle="Synthesized cross-incident root causes and remediation patterns (unverified guidance)"
          accent="purple"
          badge={
            <InfoPill tone="purple">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Reflect Engine
            </InfoPill>
          }
        >
          <form onSubmit={(e) => void handleReflectSubmit(e)} className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {REFLECT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReflectQuery(preset)}
                  className="rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 text-left text-[11px] text-purple-200 transition hover:bg-purple-500/20"
                >
                  {preset}
                </button>
              ))}
            </div>

            <label htmlFor={reflectInputId} className="block text-xs font-medium text-slate-300">
              Reflection Prompt
            </label>
            <textarea
              id={reflectInputId}
              rows={2}
              value={reflectQuery}
              onChange={(e) => setReflectQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2 text-xs text-slate-100 focus:border-purple-500 focus-visible:outline-2 focus-visible:outline-purple-400"
            />
            <button
              type="submit"
              disabled={reflecting}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 px-4 text-xs font-semibold text-white transition hover:from-purple-500 hover:to-blue-500 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-purple-400"
            >
              {reflecting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {reflecting ? "Reflecting..." : "Generate Reflect Insights"}
            </button>
          </form>

          {reflectError ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{reflectError}</span>
            </div>
          ) : null}

          {reflectResult ? (
            <div className="mt-4 space-y-2.5 rounded-xl border border-purple-500/30 bg-purple-500/5 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold uppercase tracking-wider text-purple-300">
                  Synthesized Insight (Unverified)
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Backing facts: {reflectResult.based_on_count}
                </span>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-200">
                {reflectResult.insight_text}
              </p>
              <p className="border-t border-purple-500/20 pt-2 text-[11px] text-slate-400">
                {reflectResult.disclaimer}
              </p>
            </div>
          ) : null}
        </PanelCard>
      </div>

      {/* Retained Memory Bank Inspector */}
      <PanelCard
        title="Hindsight Bank Explorer"
        subtitle={
          overview
            ? `Bank: ${overview.bank_id} · ${overview.total_memories} retained item(s) · ${overview.mental_models_count} mental model(s)`
            : "Inspect retained incident facts, AI hypotheses, and resolution outcomes in Hindsight Cloud"
        }
        accent="neutral"
        badge={
          <button
            type="button"
            disabled={loadingOverview}
            onClick={() => void loadOverview()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-blue-500/50 disabled:opacity-60"
          >
            {loadingOverview ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Refresh Bank
          </button>
        }
      >
        {overviewError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{overviewError}</span>
          </div>
        ) : overview && overview.memories.length > 0 ? (
          <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
            {overview.memories.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5 text-xs"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-blue-300">
                      <Database className="h-3 w-3" aria-hidden="true" />
                      {item.fact_type ?? "memory"}
                    </span>
                    {item.context ? (
                      <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        {item.context}
                      </span>
                    ) : null}
                  </div>
                  {item.occurred_at ? (
                    <span className="text-[11px] text-slate-500">
                      {new Date(item.occurred_at).toLocaleString()}
                    </span>
                  ) : null}
                </div>
                <p className="leading-relaxed text-slate-200">{item.text}</p>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4 text-xs text-slate-400">
            {loadingOverview
              ? "Loading retained memories from Hindsight Cloud..."
              : "No memories are stored in this Hindsight bank yet. Log an incident or record an outcome to retain your first memory."}
          </div>
        )}
      </PanelCard>
    </div>
  );
}

