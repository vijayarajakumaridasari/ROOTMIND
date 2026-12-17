import { useId, useState } from "react";
import { Search } from "lucide-react";
import type { DashboardIncident, SeverityLevel } from "../../types/incident";
import { OriginBadge, SeverityBadge, StatusBadge } from "../ui/Badge";
import { PanelCard } from "../ui/PanelCard";

interface IncidentHistoryTableProps {
  incidents: DashboardIncident[];
  selectedIncidentId: string;
  onSelectIncident: (incidentId: string) => void;
}

export function IncidentHistoryTable({
  incidents,
  selectedIncidentId,
  onSelectIncident,
}: IncidentHistoryTableProps) {
  const captionId = useId();
  const searchInputId = useId();
  const severitySelectId = useId();

  const [query, setQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | SeverityLevel>("all");

  const filtered = incidents.filter((item) => {
    const matchesSeverity =
      severityFilter === "all" || item.severity === severityFilter;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.service.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);
    return matchesSeverity && matchesQuery;
  });

  return (
    <PanelCard
      title="Incident History"
      subtitle="Click any incident row to inspect verified facts and Stage 3 preview panels"
      badge={
        <span className="text-xs text-slate-400">
          Showing {filtered.length} of {incidents.length}
        </span>
      }
    >
      <search className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor={searchInputId} className="sr-only">
            Search incidents by title, service, or error log
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            id={searchInputId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by service, title, or log text..."
            className="min-h-11 w-full rounded-xl border border-slate-800 bg-slate-950/70 pr-3.5 pl-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor={severitySelectId}
            className="text-xs font-medium text-slate-400"
          >
            Severity
          </label>
          <select
            id={severitySelectId}
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(e.target.value as "all" | SeverityLevel)
            }
            className="min-h-11 rounded-xl border border-slate-800 bg-slate-950/80 px-3 text-sm text-slate-200 focus:border-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </search>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="table-wrapper max-h-[380px] rounded-xl border border-slate-800/80"
      >
        <table className="responsive-incident-table w-full border-collapse text-left text-sm">
          <caption id={captionId} className="sr-only">
            Logged software incidents and sample preview entries
          </caption>
          <thead className="sticky top-0 z-10 bg-slate-950/95 text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th scope="col" className="border-b border-slate-800 px-4 py-3">
                Incident
              </th>
              <th scope="col" className="border-b border-slate-800 px-4 py-3">
                Service
              </th>
              <th scope="col" className="border-b border-slate-800 px-4 py-3">
                Severity
              </th>
              <th scope="col" className="border-b border-slate-800 px-4 py-3">
                Status
              </th>
              <th scope="col" className="border-b border-slate-800 px-4 py-3">
                Source
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-sm text-slate-400"
                >
                  No incidents match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((incident) => {
                const selected = incident.id === selectedIncidentId;
                return (
                  <tr
                    key={incident.id}
                    onClick={() => onSelectIncident(incident.id)}
                    className={`cursor-pointer transition ${
                      selected
                        ? "bg-blue-500/12"
                        : "hover:bg-slate-900/60"
                    }`}
                  >
                    <th
                      scope="row"
                      className="px-4 py-3 font-medium text-slate-100"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectIncident(incident.id)}
                        className="text-left hover:text-blue-300 focus-visible:outline-2 focus-visible:outline-blue-400"
                      >
                        <span className="block">{incident.title}</span>
                        <span className="mt-0.5 block font-mono text-[11px] font-normal text-slate-400">
                          {incident.id.slice(0, 14)} ·{" "}
                          {new Date(incident.createdAt).toLocaleString()}
                        </span>
                      </button>
                    </th>
                    <td data-label="Service" className="px-4 py-3">
                      <code className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs text-blue-300">
                        {incident.service}
                      </code>
                    </td>
                    <td data-label="Severity" className="px-4 py-3">
                      <SeverityBadge severity={incident.severity} />
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <StatusBadge status={incident.status} />
                    </td>
                    <td data-label="Source" className="px-4 py-3">
                      <OriginBadge origin={incident.origin} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </PanelCard>
  );
}

