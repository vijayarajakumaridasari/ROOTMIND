import {
  Activity,
  BrainCircuit,
  Database,
  GitCompare,
  History,
  LayoutDashboard,
  Menu,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { API_BASE_URL } from "../../api/client";
import type { NavSection } from "../../types/incident";

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  backendStatus: "checking" | "online" | "offline";
  healthEnvironment?: string;
  databaseBackend?: string;
  aiConfigured?: boolean;
  memoryConfigured?: boolean;
  onRetryHealth: () => void;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: "overview",
    label: "Command Overview",
    description: "Metrics & active triage",
    icon: LayoutDashboard,
  },
  {
    id: "new-incident",
    label: "Log Incident",
    description: "Persist & retain in Hindsight",
    icon: PlusCircle,
  },
  {
    id: "history",
    label: "Incident History",
    description: "Search & filter logs",
    icon: History,
  },
  {
    id: "analysis",
    label: "AI & Memory View",
    description: "Root cause & recalled fixes",
    icon: BrainCircuit,
  },
  {
    id: "compare",
    label: "Memory Compare",
    description: "Memory OFF vs Memory ON",
    icon: GitCompare,
  },
  {
    id: "memory",
    label: "Hindsight Memory",
    description: "Retained bank, Recall & Reflect",
    icon: Database,
  },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  backendStatus,
  healthEnvironment,
  databaseBackend,
  aiConfigured,
  memoryConfigured,
  onRetryHealth,
  mobileOpen,
  onToggleMobile,
}: SidebarProps) {
  const statusDisplay = {
    checking: {
      dot: "bg-amber-400 animate-pulse",
      text: "Checking FastAPI...",
      box: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    online: {
      dot: "bg-emerald-400",
      text: "FastAPI Online",
      box: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    offline: {
      dot: "bg-rose-400",
      text: "Backend Offline",
      box: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    },
  }[backendStatus];

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    if (mobileOpen) {
      onToggleMobile();
    }
  };

  return (
    <>
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#070B16]/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 shadow-lg shadow-blue-500/20">
            <BrainCircuit className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <span className="text-sm font-bold tracking-wide text-white">
              ROOTMIND
            </span>
            <p className="text-[11px] text-slate-400">Incident Response UI</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleMobile}
          aria-expanded={mobileOpen}
          aria-controls="primary-sidebar-nav"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-200 transition hover:border-blue-500/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Mobile backdrop */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onToggleMobile}
          aria-hidden="true"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        id="primary-sidebar-nav"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-800/80 bg-[#070B16] transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 shadow-lg shadow-blue-600/25">
            <BrainCircuit className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-wider text-white">
                ROOTMIND
              </span>
              <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                HINDSIGHT
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Self-Learning Incident Agent
            </p>
          </div>
        </div>

        <nav aria-label="Primary" className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`group flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
                  isActive
                    ? "border-blue-500/40 bg-gradient-to-r from-blue-500/15 to-purple-500/10 text-white shadow-sm"
                    : "border-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/60 hover:text-slate-200"
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    isActive
                      ? "bg-blue-500/20 text-blue-300"
                      : "bg-slate-900 text-slate-400 group-hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {item.description}
                  </span>
                </span>
                {isActive ? (
                  <span
                    className="h-5 w-1 rounded-full bg-gradient-to-b from-blue-400 to-purple-400"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* System & Safety Footer */}
        <div className="space-y-3 border-t border-slate-800/80 p-4">
          <div className={`rounded-xl border px-3 py-2.5 ${statusDisplay.box}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium">
                <span
                  className={`h-2 w-2 rounded-full ${statusDisplay.dot}`}
                  aria-hidden="true"
                />
                <span>{statusDisplay.text}</span>
              </div>
              <button
                type="button"
                onClick={onRetryHealth}
                title="Re-check FastAPI /health"
                aria-label="Re-check FastAPI backend health"
                className="rounded-md p-1 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-blue-400"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[11px] opacity-85">
              {backendStatus === "online"
                ? `DB: ${databaseBackend ?? "sqlite"} · ${aiConfigured ? "Groq OK" : "Groq Unset"} · ${memoryConfigured ? "Hindsight OK" : "Hindsight Unset"}`
                : backendStatus === "checking"
                  ? "Probing /health endpoint..."
                  : "Unreachable — verify port 8000"}
            </p>
            {backendStatus === "online" && healthEnvironment ? (
              <p className="mt-0.5 text-[10px] opacity-70">
                Env: {healthEnvironment}
              </p>
            ) : null}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-[11px] text-slate-400">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-blue-400"
              aria-hidden="true"
            />
            <span>
              Advisory mode only. ROOTMIND never executes production fixes
              automatically.
            </span>
          </div>

          <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 truncate">
              <Activity className="h-3 w-3 shrink-0 text-purple-400" aria-hidden="true" />
              {API_BASE_URL.replace(/^https?:\/\//, "")}
            </span>
            <span>v0.1.0</span>
          </div>
        </div>
      </aside>
    </>
  );
}
