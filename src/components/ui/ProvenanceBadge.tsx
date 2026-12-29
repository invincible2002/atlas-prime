import type { DataProvenance } from "@/types";
import { cn } from "@/lib/utilities/cn";

const STYLES: Record<DataProvenance, { dot: string; wrap: string; label: string }> = {
  LIVE: {
    dot: "bg-emerald-400",
    wrap: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300",
    label: "Live",
  },
  HISTORICAL: {
    dot: "bg-amber-400",
    wrap: "border-amber-400/30 bg-amber-500/10 text-amber-300",
    label: "Historical",
  },
  SAMPLE: {
    dot: "bg-sky-400",
    wrap: "border-sky-400/30 bg-sky-500/10 text-sky-300",
    label: "Reference",
  },
  UNAVAILABLE: {
    dot: "bg-rose-400",
    wrap: "border-rose-400/30 bg-rose-500/10 text-rose-300",
    label: "Unavailable",
  },
};

interface ProvenanceBadgeProps {
  status: DataProvenance;
  source?: string;
  className?: string;
}

export function ProvenanceBadge({ status, source, className }: ProvenanceBadgeProps) {
  const s = STYLES[status];
  return (
    <span
      title={source ? `${s.label} · ${source}` : s.label}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.14em] whitespace-nowrap",
        s.wrap,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", s.dot)} aria-hidden="true" />
      <span className="shrink-0">{s.label}</span>
      {source ? (
        <span className="min-w-0 truncate text-slate-300/80 normal-case tracking-normal">
          · {source}
        </span>
      ) : null}
    </span>
  );
}
