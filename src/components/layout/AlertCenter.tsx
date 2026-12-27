"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Bell,
  Flame,
  Orbit,
  RefreshCw,
  ShieldCheck,
  Wind,
  X,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, GlobalAlert } from "@/types";

type SeverityFilter = "all" | GlobalAlert["severity"];

const SEVERITY_STYLES: Record<
  GlobalAlert["severity"],
  { border: string; badge: string; label: string }
> = {
  critical: {
    border: "border-rose-500/45 bg-rose-500/[0.08] hover:border-rose-400/70",
    badge: "border-rose-400/45 bg-rose-500/20 text-rose-200",
    label: "Critical",
  },
  warning: {
    border: "border-amber-400/35 bg-amber-500/[0.07] hover:border-amber-300/60",
    badge: "border-amber-400/45 bg-amber-500/20 text-amber-200",
    label: "Warning",
  },
  advisory: {
    border: "border-cyan-400/25 bg-cyan-500/[0.05] hover:border-cyan-400/50",
    badge: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
    label: "Advisory",
  },
};

function DomainIcon({ domain }: { domain: GlobalAlert["domain"] }) {
  switch (domain) {
    case "seismic":
      return <Activity className="h-4 w-4 text-orange-300 shrink-0" aria-hidden="true" />;
    case "air-quality":
      return <Wind className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />;
    case "space":
      return <Orbit className="h-4 w-4 text-sky-300 shrink-0" aria-hidden="true" />;
    case "event":
      return <Flame className="h-4 w-4 text-rose-300 shrink-0" aria-hidden="true" />;
  }
}

const emptySubscribe = () => () => {};

export function AlertCenter() {
  const [open, setOpen] = useState(false);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const { data: env, isLoading, isFetching, refetch } = useQuery<ApiEnvelope<GlobalAlert[]>>({
    queryKey: ["global-alerts"],
    queryFn: async () => (await fetch("/api/alerts")).json(),
    staleTime: 2 * 60_000,
    refetchInterval: 3 * 60_000,
  });

  const alerts = useMemo(() => env?.data ?? [], [env?.data]);

  const counts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let advisory = 0;
    for (const a of alerts) {
      if (a.severity === "critical") critical++;
      else if (a.severity === "warning") warning++;
      else advisory++;
    }
    return { critical, warning, advisory };
  }, [alerts]);

  const filtered = useMemo(
    () => (severityFilter === "all" ? alerts : alerts.filter((a) => a.severity === severityFilter)),
    [alerts, severityFilter]
  );

  const badgeClass =
    counts.critical > 0
      ? "bg-rose-500 text-white"
      : counts.warning > 0
        ? "bg-amber-400 text-[#040914]"
        : "bg-cyan-400 text-[#040914]";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          alerts.length > 0
            ? `Global Alert Center (${alerts.length} active)`
            : "Global Alert Center"
        }
        className="relative inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-200 transition hover:border-cyan-400/45 hover:bg-cyan-500/10 hover:text-white"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {alerts.length > 0 && (
          <span
            className={cn(
              "absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold leading-none shadow-sm",
              badgeClass
            )}
          >
            {alerts.length > 99 ? "99+" : alerts.length}
          </span>
        )}
      </button>

      {mounted &&
        open &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex justify-end">
            <div
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Global Alert Center"
              className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#040914]/96 shadow-2xl backdrop-blur-xl"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold tracking-wide text-white">
                      Global Alert Center
                    </h2>
                    <ProvenanceBadge status={env?.meta.status ?? "UNAVAILABLE"} />
                  </div>
                  <p className="mt-1 text-[11px] font-mono text-slate-400">
                    {env?.meta.note ?? "Polling live hazard and atmospheric feeds…"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => refetch()}
                    disabled={isFetching}
                    aria-label="Refresh alerts"
                    className="rounded-lg border border-white/12 p-1.5 text-slate-300 transition hover:border-cyan-400/40 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw
                      className={cn("h-4 w-4", isFetching && "animate-spin")}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close alerts"
                    className="rounded-lg border border-white/12 p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Severity Filter Pills */}
              <div
                className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] px-5 py-3"
                role="group"
                aria-label="Filter alerts by severity"
              >
                {[
                  { id: "all" as const, label: `All (${alerts.length})` },
                  { id: "critical" as const, label: `Critical (${counts.critical})` },
                  { id: "warning" as const, label: `Warning (${counts.warning})` },
                  { id: "advisory" as const, label: `Advisory (${counts.advisory})` },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSeverityFilter(item.id)}
                    aria-pressed={severityFilter === item.id}
                    className={cn(
                      "rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider transition",
                      severityFilter === item.id
                        ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Alert List */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
                {isLoading ? (
                  <p className="py-12 text-center font-mono text-xs text-cyan-300">
                    Querying USGS, Open-Meteo, NOAA &amp; NASA feeds…
                  </p>
                ) : filtered.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 text-center space-y-2">
                    <ShieldCheck
                      className="mx-auto h-7 w-7 text-emerald-400/80"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-medium text-white">
                      {env?.meta.status === "UNAVAILABLE"
                        ? "Alert feeds currently unreachable"
                        : severityFilter === "all"
                          ? "All monitored feeds currently quiet"
                          : `No ${severityFilter} alerts active`}
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      Thresholds: USGS M5.0+ or tsunami-flagged quakes, global hubs with US AQI
                      &gt; 150, NOAA Kp ≥ 4 or solar wind ≥ 600 km/s, and open NASA EONET events.
                    </p>
                  </div>
                ) : (
                  filtered.map((alert) => {
                    const style = SEVERITY_STYLES[alert.severity];
                    return (
                      <Link
                        key={alert.id}
                        href={alert.href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "block rounded-xl border p-3.5 transition group",
                          style.border
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <DomainIcon domain={alert.domain} />
                            <span
                              className={cn(
                                "rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider",
                                style.badge
                              )}
                            >
                              {style.label}
                            </span>
                            <span className="truncate font-mono text-[10px] text-slate-300">
                              {alert.metricLabel}
                            </span>
                          </div>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-slate-500 shrink-0 transition group-hover:translate-x-0.5 group-hover:text-cyan-300"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-white leading-snug">
                          {alert.title}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-300/90 leading-relaxed">
                          {alert.detail}
                        </p>
                        <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                          <span>{alert.source}</span>
                          <span>{formatRelativeTime(alert.timestamp)}</span>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>

              {/* Footer quick links */}
              <div className="border-t border-white/[0.08] px-5 py-3 flex items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-3 text-cyan-300">
                  <Link href="/news?tab=seismic" onClick={() => setOpen(false)} className="hover:underline">
                    Seismic
                  </Link>
                  <Link href="/weather" onClick={() => setOpen(false)} className="hover:underline">
                    Radar
                  </Link>
                  <Link href="/satellites" onClick={() => setOpen(false)} className="hover:underline">
                    Space
                  </Link>
                </div>
                <span className="text-[10px] text-slate-500">Zero fabricated alerts</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
