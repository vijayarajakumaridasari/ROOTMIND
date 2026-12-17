import type { ReactNode } from "react";

interface PanelCardProps {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  accent?: "blue" | "purple" | "neutral";
  children: ReactNode;
  className?: string;
}

const ACCENT_BORDERS = {
  blue: "border-blue-500/25 shadow-[0_0_30px_-18px_rgba(59,130,246,0.45)]",
  purple: "border-purple-500/25 shadow-[0_0_30px_-18px_rgba(139,92,246,0.45)]",
  neutral: "border-slate-800/90",
};

export function PanelCard({
  title,
  subtitle,
  badge,
  accent = "neutral",
  children,
  className = "",
}: PanelCardProps) {
  return (
    <section
      className={`rounded-2xl border bg-[#0B1120]/90 p-5 backdrop-blur-sm ${ACCENT_BORDERS[accent]} ${className}`}
    >
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
          ) : null}
        </div>
        {badge ? <div className="shrink-0">{badge}</div> : null}
      </header>
      {children}
    </section>
  );
}

