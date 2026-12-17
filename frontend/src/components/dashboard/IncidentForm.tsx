import { useId, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Send, Sparkles } from "lucide-react";
import type {
  IncidentCreatePayload,
  SeverityLevel,
} from "../../types/incident";
import { PanelCard } from "../ui/PanelCard";
import { InfoPill } from "../ui/Badge";

interface IncidentFormProps {
  onSubmitIncident: (payload: IncidentCreatePayload) => Promise<void>;
  backendStatus: "checking" | "online" | "offline";
}

const SEVERITIES: Array<{ value: SeverityLevel; label: string }> = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

export function IncidentForm({
  onSubmitIncident,
  backendStatus,
}: IncidentFormProps) {
  const formHeadingId = useId();
  const titleId = useId();
  const serviceId = useId();
  const descriptionId = useId();

  const [title, setTitle] = useState("");
  const [service, setService] = useState("");
  const [severity, setSeverity] = useState<SeverityLevel>("high");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const loadSamplePayload = () => {
    setTitle("PostgreSQL connection pool exhausted");
    setService("orders-db");
    setSeverity("critical");
    setDescription(
      "FATAL: remaining connection slots are reserved for non-replication superuser connections; orders-service DB queries timing out after 30s.",
    );
    setFeedback(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (title.trim().length < 3 || service.trim().length < 2 || description.trim().length < 5) {
      setFeedback({
        type: "error",
        message:
          "Please fill out Title (min 3 chars), Service (min 2 chars), and Error Description (min 5 chars).",
      });
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitIncident({
        title: title.trim(),
        service: service.trim(),
        severity,
        description: description.trim(),
      });
      setTitle("");
      setService("");
      setDescription("");
      setSeverity("high");
      setFeedback({
        type: "success",
        message:
          "Incident logged to FastAPI backend (POST /incidents). Select it in history to inspect verified facts.",
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Unable to reach FastAPI backend.";
      setFeedback({
        type: "error",
        message: `${msg} Ensure uvicorn is running on 127.0.0.1:8000.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PanelCard
      title="Log New Incident"
      subtitle="Verified incident intake wired to FastAPI POST /incidents"
      accent="blue"
      badge={
        <button
          type="button"
          onClick={loadSamplePayload}
          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/35 bg-purple-500/10 px-2.5 py-1 text-xs font-medium text-purple-300 transition hover:bg-purple-500/20 focus-visible:outline-2 focus-visible:outline-purple-400"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Fill Sample DB Failure
        </button>
      }
    >
      <form
        onSubmit={handleSubmit}
        aria-labelledby={formHeadingId}
        className="space-y-4"
      >
        <span id={formHeadingId} className="sr-only">
          Log New Incident Form
        </span>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={titleId}
              className="text-xs font-medium text-slate-300"
            >
              Incident Title <span aria-hidden="true" className="text-rose-400">*</span>
            </label>
            <input
              id={titleId}
              name="title"
              type="text"
              required
              minLength={3}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Checkout API 502 Bad Gateway"
              className="min-h-11 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-400"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={serviceId}
              className="text-xs font-medium text-slate-300"
            >
              Affected Service <span aria-hidden="true" className="text-rose-400">*</span>
            </label>
            <input
              id={serviceId}
              name="service"
              type="text"
              required
              minLength={2}
              maxLength={100}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder="e.g., orders-db, checkout-api"
              className="min-h-11 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2 font-mono text-sm text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-blue-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-400"
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-slate-300">
            Severity Level <span aria-hidden="true" className="text-rose-400">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {SEVERITIES.map((item) => {
              const selected = severity === item.value;
              return (
                <label
                  key={item.value}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-400 ${
                    selected
                      ? "border-blue-500 bg-blue-500/20 text-white"
                      : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  <input
                    type="radio"
                    name="severity"
                    value={item.value}
                    checked={selected}
                    onChange={() => setSeverity(item.value)}
                    className="sr-only"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={descriptionId}
            className="text-xs font-medium text-slate-300"
          >
            Error Log / Failure Description{" "}
            <span aria-hidden="true" className="text-rose-400">*</span>
          </label>
          <textarea
            id={descriptionId}
            name="description"
            required
            minLength={5}
            maxLength={10000}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Paste stack trace, error log excerpt, or observed outage behavior..."
            className="rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-slate-100 placeholder:font-sans placeholder:text-sm placeholder:text-slate-500 focus:border-blue-500 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-400"
          />
        </div>

        {feedback ? (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <InfoPill tone={backendStatus === "online" ? "blue" : "neutral"}>
            {backendStatus === "online"
              ? "Ready: submits directly to FastAPI"
              : backendStatus === "checking"
                ? "Checking FastAPI connection..."
                : "Backend offline: start FastAPI to persist"}
          </InfoPill>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:from-blue-500 hover:to-purple-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Submitting Incident..." : "Submit Incident"}
          </button>
        </div>
      </form>
    </PanelCard>
  );
}

