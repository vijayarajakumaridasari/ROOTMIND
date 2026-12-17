import {
  AlertTriangle,
  Database,
  Flame,
  Layers,
} from "lucide-react";
import type { DashboardIncident } from "../../types/incident";

interface StatsOverviewProps {
  incidents: DashboardIncident[];
  backendStatus: "checking" | "online" | "offline";
}

export function StatsOverview({ incidents, backendStatus }: StatsOverviewProps) {
  const totalCount = incidents.length;
  const activeCount = incidents.filter((item) => item.status !== "resolved").length;
  const highCriticalCount = incidents.filter(
    (item) => item.severity === "critical" || item.severity === "high",
  ).length;
  const backendLoggedCount = incidents.filter(
    (item) => item.origin === "backend",
  ).length;

  const cards = [
    {
      label: "Tracked Incidents",
      value: String(totalCount),
      hint: `${backendLoggedCount} logged to backend, ${totalCount - backendLoggedCount} preview`,
      icon: Layers,
      accent: "from-blue-500/20 to-blue-500/5 text-blue-300 border-blue-500/25",
    },
    {
      label: "Active / Unresolved",
      value: String(activeCount),
      hint: "Open or currently investigating",
      icon: AlertTriangle,
      accent: "from-purple-500/20 to-purple-500/5 text-purple-300 border-purple-500/25",
    },
    {
      label: "Critical & High",
      value: String(highCriticalCount),
      hint: "Elevated production priority",
      icon: Flame,
      accent: "from-rose-500/20 to-rose-500/5 text-rose-300 border-rose-500/25",
    },
    {
      label: "FastAPI Ingestion",
      value:
        backendStatus === "online"
          ? "Connected"
          : backendStatus === "checking"
            ? "Checking"
            : "Offline",
      hint:
        backendStatus === "online"
          ? "POST /incidents ready"
          : backendStatus === "checking"
            ? "Probing GET /health..."
            : "Start uvicorn on :8000 for live logs",
      icon: Database,
      accent:
        backendStatus === "online"
          ? "from-emerald-500/20 to-emerald-500/5 text-emerald-300 border-emerald-500/25"
          : "from-amber-500/20 to-amber-500/5 text-amber-300 border-amber-500/25",
    },
  ];

  return (
    <section aria-label="Incident statistics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <article
            key={card.label}
            className={`rounded-2xl border bg-gradient-to-br p-4 ${card.accent}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                {card.label}
              </span>
              <Icon className="h-4 w-4 opacity-90" aria-hidden="true" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tracking-tight text-white">
              {card.value}
            </p>
            <p className="mt-1 text-xs text-slate-400">{card.hint}</p>
          </article>
        );
      })}
    </section>
  );
}

