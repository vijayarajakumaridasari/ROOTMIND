import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  ShieldAlert,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import type { DashboardIncident, OutcomeFeedback } from "../../types/incident";
import { InfoPill, OutcomeBadge } from "../ui/Badge";
import { PanelCard } from "../ui/PanelCard";

interface RecommendationsPanelProps {
  incident: DashboardIncident;
  onRecordOutcome: (incidentId: string, outcome: OutcomeFeedback) => Promise<void>;
}

export function RecommendationsPanel({
  incident,
  onRecordOutcome,
}: RecommendationsPanelProps) {
  const liveAnalysis = incident.latestAnalysis?.ai_analysis;
  const sampleRecommendations = incident.sampleRecommendations ?? [];
  const [savingOutcome, setSavingOutcome] = useState<OutcomeFeedback | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    setFeedback(null);
    setSavingOutcome(null);
  }, [incident.id]);

  const handleOutcomeClick = async (outcome: OutcomeFeedback) => {
    setFeedback(null);
    setSavingOutcome(outcome);
    try {
      await onRecordOutcome(incident.id, outcome);
      setFeedback({
        type: "success",
        message:
          incident.origin === "backend"
            ? `Saved "${outcome.replace("_", " ")}" outcome to FastAPI persistent database.`
            : `Updated sample UI preview locally (sample entries are not stored in the backend database).`,
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Failed to save outcome to backend.";
      setFeedback({
        type: "error",
        message: `${msg} Outcome was not saved.`,
      });
    } finally {
      setSavingOutcome(null);
    }
  };

  return (
    <PanelCard
      title="Resolution Recommendations & Learning Loop"
      subtitle="Human-in-the-loop advisory steps — zero automatic command execution"
      accent="neutral"
      badge={
        <InfoPill tone="neutral">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          Read-Only Advisory
        </InfoPill>
      }
    >
      <div className="space-y-4">
        {liveAnalysis ? (
          <div className="space-y-4">
            <div className="space-y-3">
              {liveAnalysis.recommended_remediations.map((rec, index) => (
                <div
                  key={`${rec.step_title}-${index}`}
                  className="rounded-xl border border-slate-800 bg-slate-950/65 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-500/15 text-xs font-semibold text-blue-300">
                        {index + 1}
                      </span>
                      <span>{rec.step_title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[11px] text-blue-300">
                        Advisory Only
                      </span>
                      <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] capitalize text-slate-300">
                        {rec.risk_level} risk
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {rec.rationale}
                  </p>
                  {rec.diagnostic_command_preview ? (
                    <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-slate-800 bg-[#060913] px-3 py-2 font-mono text-xs text-blue-200">
                      <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                      <span className="overflow-x-auto">
                        {rec.diagnostic_command_preview}
                      </span>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            {liveAnalysis.prevention_suggestions.length > 0 ? (
              <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-300">
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                  Prevention Suggestions
                </div>
                <ul className="list-inside list-disc space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {liveAnalysis.prevention_suggestions.map((suggestion) => (
                    <li key={suggestion}>{suggestion}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : sampleRecommendations.length > 0 ? (
          <div className="space-y-3">
            {sampleRecommendations.map((rec, index) => (
              <div
                key={rec.id}
                className="rounded-xl border border-slate-800 bg-slate-950/65 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-500/15 text-xs font-semibold text-blue-300">
                      {index + 1}
                    </span>
                    <span>{rec.stepTitle}</span>
                  </div>
                  <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] capitalize text-slate-300">
                    {rec.riskLevel} risk
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {rec.rationale}
                </p>
                {rec.readOnlyCommandPreview ? (
                  <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-slate-800 bg-[#060913] px-3 py-2 font-mono text-xs text-blue-200">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    <span className="overflow-x-auto">
                      {rec.readOnlyCommandPreview}
                    </span>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-4 text-xs leading-relaxed text-slate-400">
            <div className="mb-1 flex items-center gap-2 font-medium text-slate-200">
              <Wrench className="h-4 w-4 text-purple-400" aria-hidden="true" />
              Recommendations Awaiting Groq AI Analysis
            </div>
            Click <strong className="text-slate-200">Analyze with Groq AI</strong>{" "}
            for <code className="text-blue-300">{incident.service}</code> to
            generate advisory remediation steps and prevention suggestions.
          </div>
        )}

        {/* Outcome Feedback Controls */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Resolution Outcome Feedback
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {incident.origin === "backend"
                  ? "Persists outcome to FastAPI database (PATCH /incidents/:id/outcome); Hindsight aretain() connects in Stage 4."
                  : "Sample UI preview item — toggles local preview state only."}
              </p>
            </div>
            {incident.recordedOutcome ? (
              <OutcomeBadge outcome={incident.recordedOutcome} />
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={savingOutcome !== null}
              onClick={() => void handleOutcomeClick("succeeded")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              {savingOutcome === "succeeded" ? "Saving..." : "Mark Fix Succeeded"}
            </button>
            <button
              type="button"
              disabled={savingOutcome !== null}
              onClick={() => void handleOutcomeClick("partially_worked")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {savingOutcome === "partially_worked" ? "Saving..." : "Partially Worked"}
            </button>
            <button
              type="button"
              disabled={savingOutcome !== null}
              onClick={() => void handleOutcomeClick("failed")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-rose-400"
            >
              <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
              {savingOutcome === "failed" ? "Saving..." : "Mark Fix Failed"}
            </button>
          </div>

          {feedback ? (
            <div
              role="status"
              aria-live="polite"
              className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                feedback.type === "success"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          ) : null}
        </div>
      </div>
    </PanelCard>
  );
}
