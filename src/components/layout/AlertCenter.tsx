"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flame,
  Newspaper,
  Orbit,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wind,
  X,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { useAutoRefreshCountdown } from "@/hooks/useAutoRefreshCountdown";
import { matchesAlertRules } from "@/lib/preferences";
import {
  buildBriefingJson,
  buildBriefingMarkdown,
  downloadTextFile,
} from "@/lib/utilities/briefing";
import { formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type { AlertsResponse, GlobalAlert } from "@/types";

type SeverityFilter = "all" | GlobalAlert["severity"];
type DrawerTab = "alerts" | "news";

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
    case "disaster":
      return <ShieldAlert className="h-4 w-4 text-rose-300 shrink-0" aria-hidden="true" />;
    case "air-quality":
      return <Wind className="h-4 w-4 text-amber-300 shrink-0" aria-hidden="true" />;
    case "space":
      return <Orbit className="h-4 w-4 text-sky-300 shrink-0" aria-hidden="true" />;
    case "event":
      return <Flame className="h-4 w-4 text-rose-300 shrink-0" aria-hidden="true" />;
    case "news":
      return <Newspaper className="h-4 w-4 text-cyan-300 shrink-0" aria-hidden="true" />;
  }
}

const emptySubscribe = () => () => {};

export function AlertCenter() {
  const { prefs, refreshIntervalMs } = usePreferences();
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<GlobalAlert[]>([]);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("alerts");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");

  // Batch rotation refs so every auto-sync pulls fresh upstream data and rotates to the next 20 alerts
  const pendingPageRef = useRef<number | null>(null);
  const forceFreshRef = useRef(false);
  const lastFetchedAtRef = useRef<string | null>(null);
  const currentMetaRef = useRef<{ page: number; totalPages: number }>({ page: 0, totalPages: 1 });
  const initialFetchDoneRef = useRef(false);
  const seenRuleIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const { data: env, isLoading, isFetching, dataUpdatedAt, refetch } = useQuery<AlertsResponse>({
    queryKey: ["global-alerts"],
    queryFn: async () => {
      const qs = new URLSearchParams();
      let targetPage = 0;

      if (pendingPageRef.current !== null) {
        targetPage = pendingPageRef.current;
        pendingPageRef.current = null;
      } else if (initialFetchDoneRef.current) {
        // Automatic refresh: advance to next batch of 20 verified alerts + pin any newly arrived ones
        const { page, totalPages } = currentMetaRef.current;
        targetPage = totalPages > 1 ? (page + 1) % totalPages : 0;
        qs.set("fresh", "1");
      }

      if (forceFreshRef.current) {
        qs.set("fresh", "1");
        forceFreshRef.current = false;
      }

      if (targetPage > 0) qs.set("page", String(targetPage));
      if (initialFetchDoneRef.current && lastFetchedAtRef.current) {
        qs.set("since", lastFetchedAtRef.current);
      }

      const url = qs.toString() ? `/api/alerts?${qs.toString()}` : "/api/alerts";
      const json = (await (await fetch(url, { cache: "no-store" })).json()) as AlertsResponse;

      initialFetchDoneRef.current = true;
      currentMetaRef.current = { page: json.page ?? 0, totalPages: json.totalPages ?? 1 };
      if (json.meta?.fetchedAt) {
        lastFetchedAtRef.current = json.meta.fetchedAt;
      }

      // Evaluate personal alert watch rules on newly arrived alerts (seed on first fetch to avoid spam)
      const incoming = json.data ?? [];
      if (seenRuleIdsRef.current === null) {
        seenRuleIdsRef.current = new Set(incoming.map((a) => a.id));
      } else {
        const freshMatches: GlobalAlert[] = [];
        for (const a of incoming) {
          if (!seenRuleIdsRef.current.has(a.id)) {
            seenRuleIdsRef.current.add(a.id);
            if (a.isNew && matchesAlertRules(a, prefs.alertRules)) {
              freshMatches.push(a);
            }
          }
        }
        if (freshMatches.length > 0) {
          setToasts((prev) => [...freshMatches.slice(0, 2), ...prev].slice(0, 3));
          if (
            prefs.alertRules.browserNotifications &&
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            const top = freshMatches[0];
            new Notification(`ATLAS PRIME: ${top.title}`, {
              body: `${top.metricLabel ? `${top.metricLabel} · ` : ""}${top.detail}`,
            });
          }
        }
      }
      return json;
    },
    staleTime: 10_000,
    refetchInterval: refreshIntervalMs,
    refetchOnWindowFocus: true,
  });

  const { countdownLabel, lastUpdatedLabel } = useAutoRefreshCountdown(
    dataUpdatedAt,
    typeof refreshIntervalMs === "number" ? refreshIntervalMs : 20_000,
    isFetching
  );

  const alerts = useMemo(() => env?.data ?? [], [env?.data]);
  const latestNews = useMemo(() => env?.latestNews ?? [], [env?.latestNews]);
  const totalAlerts = env?.totalAlerts ?? alerts.length;
  const page = env?.page ?? 0;
  const totalPages = env?.totalPages ?? 1;
  const newCount = env?.newCount ?? 0;
  const globalCounts = env?.counts;

  const batchCounts = useMemo(() => {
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

  const handleNextBatch = () => {
    pendingPageRef.current = (page + 1) % totalPages;
    forceFreshRef.current = true;
    void refetch();
  };

  const handlePrevBatch = () => {
    pendingPageRef.current = (page - 1 + totalPages) % totalPages;
    void refetch();
  };

  const handleManualRefresh = () => {
    // Manual Refresh advances to the next 20 alerts while checking upstream for brand-new ones
    pendingPageRef.current = totalPages > 1 ? (page + 1) % totalPages : 0;
    forceFreshRef.current = true;
    void refetch();
  };

  const badgeCount = totalAlerts;
  const hasCritical = (globalCounts?.critical ?? batchCounts.critical) > 0;
  const hasWarning = (globalCounts?.warning ?? batchCounts.warning) > 0;

  const badgeClass = hasCritical
    ? "bg-rose-500 text-white"
    : hasWarning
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
          badgeCount > 0
            ? `Global Alert Center (${badgeCount} active${newCount > 0 ? `, ${newCount} new` : ""})`
            : "Global Alert Center"
        }
        className="relative inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] p-2 text-slate-200 transition hover:border-cyan-400/45 hover:bg-cyan-500/10 hover:text-white"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {badgeCount > 0 && (
          <span
            className={cn(
              "absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold leading-none shadow-sm",
              badgeClass,
              newCount > 0 && "ring-2 ring-cyan-300/70"
            )}
          >
            {badgeCount > 99 ? "99+" : badgeCount}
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
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold tracking-wide text-white">
                      Global Alert Center
                    </h2>
                    <ProvenanceBadge status={env?.meta.status ?? "UNAVAILABLE"} />
                  </div>
                  <p className="mt-1 text-[11px] font-mono text-slate-400">
                    {env?.meta.note ?? "Polling USGS, UN/EC GDACS, Open-Meteo, NOAA, NASA & 24 RSS feeds…"}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[10px] text-cyan-300/90">
                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {prefs.refreshIntervalSec === 0
                        ? "Auto-refresh: Manual"
                        : `Auto-refresh: ${prefs.refreshIntervalSec}s · Next 20 in ${countdownLabel}`}
                      {lastUpdatedLabel ? ` · ${lastUpdatedLabel}` : ""}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleManualRefresh}
                    disabled={isFetching}
                    aria-label="Refresh alerts"
                    title="Fetch fresh telemetry and advance to next 20 alerts"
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

              {/* Drawer Tab Switcher */}
              <div
                className="grid grid-cols-2 gap-1.5 border-b border-white/[0.06] px-5 py-2.5"
                role="tablist"
                aria-label="Alert Center sections"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === "alerts"}
                  onClick={() => setDrawerTab("alerts")}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 font-mono text-[11px] font-medium transition",
                    drawerTab === "alerts"
                      ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.02] text-slate-400 hover:text-white"
                  )}
                >
                  Active Alerts ({alerts.length}/{totalAlerts})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === "news"}
                  onClick={() => setDrawerTab("news")}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 font-mono text-[11px] font-medium transition",
                    drawerTab === "news"
                      ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.02] text-slate-400 hover:text-white"
                  )}
                >
                  Verified News ({latestNews.length})
                </button>
              </div>

              {/* Severity Filter Pills + Batch Rotation Controls (Active Alerts tab only) */}
              {drawerTab === "alerts" && (
                <div className="border-b border-white/[0.06] px-5 py-2.5 space-y-2">
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Filter alerts by severity"
                  >
                    {[
                      { id: "all" as const, label: `All (${alerts.length})` },
                      { id: "critical" as const, label: `Critical (${batchCounts.critical})` },
                      { id: "warning" as const, label: `Warning (${batchCounts.warning})` },
                      { id: "advisory" as const, label: `Advisory (${batchCounts.advisory})` },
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

                  {totalPages > 1 && (
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                      <span>
                        Batch {page + 1} of {totalPages} · {alerts.length} shown of {totalAlerts}
                        {newCount > 0 && (
                          <span className="ml-1.5 rounded bg-cyan-400/20 px-1.5 py-0.5 text-cyan-200">
                            {newCount} NEW
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handlePrevBatch}
                          disabled={isFetching}
                          aria-label="Previous 20 alerts"
                          className="inline-flex items-center rounded border border-white/12 px-1.5 py-0.5 text-slate-300 hover:border-cyan-400/40 hover:text-white disabled:opacity-40"
                        >
                          <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={handleNextBatch}
                          disabled={isFetching}
                          className="inline-flex items-center gap-0.5 rounded border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40"
                        >
                          Next 20
                          <ChevronRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Content Body */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
                {isLoading ? (
                  <p className="py-12 text-center font-mono text-xs text-cyan-300">
                    Querying USGS, UN/EC GDACS, Open-Meteo, NOAA, NASA &amp; 24 global RSS feeds…
                  </p>
                ) : drawerTab === "news" ? (
                  latestNews.length === 0 ? (
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 text-center space-y-2">
                      <Newspaper className="mx-auto h-7 w-7 text-slate-500" aria-hidden="true" />
                      <p className="text-sm font-medium text-white">No recent verified headlines</p>
                      <p className="text-[11px] leading-relaxed text-slate-400">
                        Only timestamped articles published within the last 24 hours from 24
                        verified global &amp; India RSS sources are displayed here.
                      </p>
                    </div>
                  ) : (
                    latestNews.map((item) => (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl border border-white/10 bg-white/[0.03] p-3.5 transition hover:border-cyan-400/45 hover:bg-cyan-500/[0.05] group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                            <span className="rounded border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 uppercase tracking-wider text-cyan-200">
                              {item.category}
                            </span>
                            {item.region === "India" && (
                              <span className="rounded border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 uppercase tracking-wider text-amber-200">
                                India
                              </span>
                            )}
                            <span className="text-slate-300">{item.source}</span>
                          </div>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 text-slate-500 shrink-0 transition group-hover:text-cyan-300"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-white leading-snug">
                          {item.title}
                        </p>
                        {item.summary && (
                          <p className="mt-1 text-[11px] text-slate-300/85 line-clamp-2 leading-relaxed">
                            {item.summary}
                          </p>
                        )}
                        <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                          <span title={new Date(item.publishedAt).toUTCString()}>
                            {formatRelativeTime(item.publishedAt)}
                          </span>
                          <span className="text-cyan-300/90">Verify primary source</span>
                        </div>
                      </a>
                    ))
                  )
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
                          : `No ${severityFilter} alerts in this batch`}
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      Sources: USGS M4.5+/tsunami, UN/EC GDACS disasters, hub US AQI &gt; 150,
                      NOAA Kp ≥ 4 / solar wind ≥ 600 km/s, NASA EONET, and verified global critical
                      news across 24 RSS feeds.
                    </p>
                  </div>
                ) : (
                  filtered.map((alert) => {
                    const style = SEVERITY_STYLES[alert.severity];
                    const inner = (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <DomainIcon domain={alert.domain} />
                            {alert.isNew && (
                              <span className="rounded-full bg-cyan-400 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#040914]">
                                NEW
                              </span>
                            )}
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
                          {alert.external ? (
                            <ArrowUpRight
                              className="h-3.5 w-3.5 text-slate-500 shrink-0 transition group-hover:text-cyan-300"
                              aria-hidden="true"
                            />
                          ) : (
                            <ArrowRight
                              className="h-3.5 w-3.5 text-slate-500 shrink-0 transition group-hover:translate-x-0.5 group-hover:text-cyan-300"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="mt-2 text-xs font-semibold text-white leading-snug">
                          {alert.title}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-300/90 leading-relaxed line-clamp-2">
                          {alert.detail}
                        </p>
                        <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                          <span>{alert.source}</span>
                          <span title={new Date(alert.timestamp).toUTCString()}>
                            {formatRelativeTime(alert.timestamp)}
                          </span>
                        </div>
                      </>
                    );

                    return alert.external ? (
                      <a
                        key={alert.id}
                        href={alert.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          "block rounded-xl border p-3.5 transition group",
                          style.border
                        )}
                      >
                        {inner}
                      </a>
                    ) : (
                      <Link
                        key={alert.id}
                        href={alert.href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "block rounded-xl border p-3.5 transition group",
                          style.border
                        )}
                      >
                        {inner}
                      </Link>
                    );
                  })
                )}
              </div>

              {/* Footer quick links + briefing export */}
              <div className="border-t border-white/[0.08] px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-3 text-cyan-300">
                  <Link href="/news" onClick={() => setOpen(false)} className="hover:underline">
                    News
                  </Link>
                  <Link href="/news?tab=seismic" onClick={() => setOpen(false)} className="hover:underline">
                    Seismic
                  </Link>
                  <Link href="/weather" onClick={() => setOpen(false)} className="hover:underline">
                    Radar
                  </Link>
                  <Link href="/satellites" onClick={() => setOpen(false)} className="hover:underline">
                    Space
                  </Link>
                  <Link href="/settings" onClick={() => setOpen(false)} className="text-amber-300 hover:underline">
                    Rules
                  </Link>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
                      downloadTextFile(
                        `atlas-prime-alerts-batch${page + 1}-${stamp}.md`,
                        buildBriefingMarkdown({
                          scopeTitle: `Live Alert & Verified News Briefing (Batch ${page + 1}/${totalPages})`,
                          alerts,
                          alertsNote: env?.meta.note,
                          latestNews,
                        }),
                        "text/markdown;charset=utf-8"
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400/50 hover:text-white"
                  >
                    <Download className="h-2.5 w-2.5" aria-hidden="true" />
                    MD
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
                      downloadTextFile(
                        `atlas-prime-alerts-batch${page + 1}-${stamp}.json`,
                        buildBriefingJson({
                          scopeTitle: `Live Alert & Verified News Briefing (Batch ${page + 1}/${totalPages})`,
                          alerts,
                          alertsNote: env?.meta.note,
                          latestNews,
                        }),
                        "application/json;charset=utf-8"
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400/50 hover:text-white"
                  >
                    <Download className="h-2.5 w-2.5" aria-hidden="true" />
                    JSON
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* In-app toast notifications for alerts matching user watch rules */}
      {mounted &&
        toasts.length > 0 &&
        createPortal(
          <div
            aria-live="polite"
            className="fixed bottom-20 right-3 left-3 sm:left-auto sm:bottom-4 sm:right-4 z-[90] flex sm:w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                role="status"
                className="rounded-xl border border-amber-400/50 bg-[#050c1a]/95 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur-xl flex items-start gap-2.5"
              >
                <DomainIcon domain={t.domain} />
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                    Watch Rule Match {t.metricLabel ? `· ${t.metricLabel}` : ""}
                  </p>
                  <p className="mt-0.5 font-semibold text-white line-clamp-2">{t.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-300 line-clamp-1">{t.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  aria-label="Dismiss alert notification"
                  className="rounded p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
