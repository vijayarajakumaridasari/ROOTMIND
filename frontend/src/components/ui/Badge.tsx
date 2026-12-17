import type { ReactNode } from "react";
import type {
  IncidentOrigin,
  IncidentStatus,
  OutcomeFeedback,
  SeverityLevel,
} from "../../types/incident";

const SEVERITY_STYLES: Record<SeverityLevel, string> = {
  critical:
    "border-rose-500/40 bg-rose-500/15 text-rose-300",
  high:
    "border-amber-500/40 bg-amber-500/15 text-amber-300",
  medium:
    "border-sky-500/40 bg-sky-500/15 text-sky-300",
  low:
    "border-slate-500/40 bg-slate-500/15 text-slate-300",
};

const STATUS_STYLES: Record<IncidentStatus, string> = {
  open: "border-rose-500/35 bg-rose-500/10 text-rose-300",
  investigating: "border-purple-500/40 bg-purple-500/15 text-purple-300",
  resolved: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
};

const OUTCOME_STYLES: Record<OutcomeFeedback, { style: string; label: string }> = {
  succeeded: {
    style: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    label: "Fix Succeeded",
  },
  partially_worked: {
    style: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    label: "Partially Worked",
  },
  failed: {
    style: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    label: "Fix Failed",
  },
};

export function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${SEVERITY_STYLES[severity]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {severity}
    </span>
  );
}

export function StatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}

export function OriginBadge({ origin }: { origin: IncidentOrigin }) {
  if (origin === "backend") {
    return (
      <span className="inline-flex items-center rounded-md border border-blue-500/40 bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-300">
        Backend Logged
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-purple-500/35 bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-300">
      Sample UI Preview
    </span>
  );
}

export function OutcomeBadge({ outcome }: { outcome: OutcomeFeedback }) {
  const meta = OUTCOME_STYLES[outcome];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.style}`}
    >
      {meta.label}
    </span>
  );
}

export function InfoPill({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "blue" | "purple";
}) {
  const tones = {
    neutral: "border-slate-700/80 bg-slate-800/70 text-slate-300",
    blue: "border-blue-500/35 bg-blue-500/10 text-blue-300",
    purple: "border-purple-500/35 bg-purple-500/10 text-purple-300",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

