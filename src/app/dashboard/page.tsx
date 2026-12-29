"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Clock,
  CloudSun,
  Download,
  FileText,
  Flame,
  Globe2,
  MapPin,
  Newspaper,
  Orbit,
  Printer,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  Wind,
  X,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { WorldClockBar } from "@/components/layout/WorldClockBar";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { WorldMap } from "@/components/maps/WorldMap";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { useAutoRefreshCountdown } from "@/hooks/useAutoRefreshCountdown";
import {
  buildBriefingJson,
  buildBriefingMarkdown,
  downloadTextFile,
} from "@/lib/utilities/briefing";
import { formatCompactNumber, formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type {
  AlertsResponse,
  ApiEnvelope,
  CountrySummary,
  EarthquakeEvent,
  GlobalAlert,
  GlobalHubWeather,
  IssTelemetry,
  NaturalEvent,
  NewsItem,
  SpaceWeatherSummary,
} from "@/types";

const FEATURED_HUB_IDS = ["new-delhi", "london", "new-york", "tokyo", "sydney", "singapore"];
const REFRESH_INTERVAL_MS = 20_000; // 20-second live sync across command center
const DEFAULT_MAP_VIEW: { center: [number, number]; zoom: number } = { center: [10, 20], zoom: 1.35 };

function aqiChipClass(aqi: number | null): string {
  if (aqi === null) return "border-white/10 text-slate-400";
  if (aqi > 200) return "border-rose-500/45 bg-rose-500/15 text-rose-200";
  if (aqi > 150) return "border-orange-400/45 bg-orange-500/15 text-orange-200";
  if (aqi > 100) return "border-amber-400/45 bg-amber-500/15 text-amber-200";
  return "border-emerald-400/35 bg-emerald-500/10 text-emerald-200";
}

function alertSeverityStyle(severity: GlobalAlert["severity"]): string {
  if (severity === "critical") return "border-rose-500/45 bg-rose-500/[0.09] hover:border-rose-400/70";
  if (severity === "warning") return "border-amber-400/35 bg-amber-500/[0.07] hover:border-amber-300/60";
  return "border-cyan-400/25 bg-cyan-500/[0.05] hover:border-cyan-400/50";
}

function AlertDomainIcon({ domain }: { domain: GlobalAlert["domain"] }) {
  switch (domain) {
    case "seismic":
      return <Activity className="h-3.5 w-3.5 text-orange-300 shrink-0" aria-hidden="true" />;
    case "disaster":
      return <ShieldAlert className="h-3.5 w-3.5 text-rose-300 shrink-0" aria-hidden="true" />;
    case "air-quality":
      return <Wind className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />;
    case "space":
      return <Orbit className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />;
    case "event":
      return <Flame className="h-3.5 w-3.5 text-rose-300 shrink-0" aria-hidden="true" />;
    case "news":
      return <Newspaper className="h-3.5 w-3.5 text-cyan-300 shrink-0" aria-hidden="true" />;
  }
}

export default function DashboardPage() {
  const { prefs, refreshIntervalMs } = usePreferences();
  const [mapLayer, setMapLayer] = useState<"events" | "seismic">("events");
  const [showPlates, setShowPlates] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedQuakeId, setSelectedQuakeId] = useState<string | null>(null);
  const [mapView, setMapView] = useState<{ center: [number, number]; zoom: number }>(DEFAULT_MAP_VIEW);
  const forceFreshRef = useRef(false);

  const { data: countriesEnv, isLoading: loadingCountries } = useQuery<ApiEnvelope<CountrySummary[]>>({
    queryKey: ["countries-all"],
    queryFn: async () => (await fetch("/api/countries")).json(),
    staleTime: 10 * 60_000,
  });

  const {
    data: alertsEnv,
    isFetching: fetchingAlerts,
    dataUpdatedAt: alertsUpdatedAt,
    refetch: refetchAlerts,
  } = useQuery<AlertsResponse>({
    queryKey: ["global-alerts"],
    queryFn: async () => {
      const fresh = forceFreshRef.current;
      const url = fresh ? "/api/alerts?fresh=1" : "/api/alerts";
      return (await fetch(url, { cache: "no-store" })).json();
    },
    staleTime: 10_000,
    refetchInterval: refreshIntervalMs,
    refetchOnWindowFocus: true,
  });

  const {
    data: newsBundle,
    isFetching: fetchingNews,
    refetch: refetchNews,
  } = useQuery<{
    news: ApiEnvelope<NewsItem[]>;
    events: ApiEnvelope<NaturalEvent[]>;
  }>({
    queryKey: ["dashboard-news-events"],
    queryFn: async () => {
      const url = forceFreshRef.current ? "/api/news?fresh=1" : "/api/news";
      return (await fetch(url, { cache: "no-store" })).json();
    },
    staleTime: 10_000,
    refetchInterval: refreshIntervalMs,
    refetchOnWindowFocus: true,
  });

  const {
    data: quakesEnv,
    isFetching: fetchingQuakes,
    refetch: refetchQuakes,
  } = useQuery<ApiEnvelope<EarthquakeEvent[]>>({
    queryKey: ["dashboard-seismic"],
    queryFn: async () => {
      const url = forceFreshRef.current
        ? "/api/seismic?mag=2.5&period=day&fresh=1"
        : "/api/seismic?mag=2.5&period=day";
      return (await fetch(url, { cache: "no-store" })).json();
    },
    staleTime: 10_000,
    refetchInterval: refreshIntervalMs,
    refetchOnWindowFocus: true,
  });

  const { data: issEnv } = useQuery<ApiEnvelope<IssTelemetry | null>>({
    queryKey: ["iss-live"],
    queryFn: async () => (await fetch("/api/space?only=iss", { cache: "no-store" })).json(),
    refetchInterval: refreshIntervalMs,
  });

  const {
    data: spaceWeatherEnv,
    isFetching: fetchingSpace,
    refetch: refetchSpace,
  } = useQuery<ApiEnvelope<SpaceWeatherSummary | null>>({
    queryKey: ["dashboard-space-weather"],
    queryFn: async () => (await fetch("/api/space?only=weather", { cache: "no-store" })).json(),
    staleTime: 10_000,
    refetchInterval: refreshIntervalMs,
    refetchOnWindowFocus: true,
  });

  const {
    data: hubsEnv,
    isFetching: fetchingHubs,
    refetch: refetchHubs,
  } = useQuery<ApiEnvelope<GlobalHubWeather[]>>({
    queryKey: ["global-weather-hubs"],
    queryFn: async () => (await fetch("/api/weather/hubs", { cache: "no-store" })).json(),
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  });

  const isSyncing = fetchingAlerts || fetchingNews || fetchingQuakes || fetchingSpace || fetchingHubs;
  const { countdownLabel, lastUpdatedLabel } = useAutoRefreshCountdown(
    alertsUpdatedAt,
    typeof refreshIntervalMs === "number" ? refreshIntervalMs : REFRESH_INTERVAL_MS,
    isSyncing
  );

  const handleManualSync = async () => {
    forceFreshRef.current = true;
    try {
      await Promise.all([
        refetchAlerts(),
        refetchNews(),
        refetchQuakes(),
        refetchSpace(),
        refetchHubs(),
      ]);
    } finally {
      forceFreshRef.current = false;
    }
  };

  const countries = useMemo(() => countriesEnv?.data ?? [], [countriesEnv]);
  const totalPopulation = useMemo(
    () => countries.reduce((sum, c) => sum + c.population, 0),
    [countries]
  );

  const regionChartData = useMemo(() => {
    const map = new Map<string, { population: number; count: number }>();
    for (const c of countries) {
      const r = c.region || "Other";
      const cur = map.get(r) ?? { population: 0, count: 0 };
      cur.population += c.population;
      cur.count += 1;
      map.set(r, cur);
    }
    return Array.from(map.entries())
      .map(([label, v]) => ({
        label,
        population: Math.round(v.population / 1e6),
        countries: v.count,
      }))
      .sort((a, b) => b.population - a.population);
  }, [countries]);

  const events = useMemo(() => newsBundle?.events.data ?? [], [newsBundle]);
  const quakes = useMemo(() => quakesEnv?.data ?? [], [quakesEnv]);
  const news = useMemo(() => newsBundle?.news.data ?? [], [newsBundle]);
  const alerts = useMemo(() => alertsEnv?.data ?? [], [alertsEnv]);
  const iss = issEnv?.data ?? null;
  const sw = spaceWeatherEnv?.data ?? null;
  const allHubs = useMemo(() => hubsEnv?.data ?? [], [hubsEnv]);

  const alertCounts = useMemo(() => {
    if (alertsEnv?.counts) return alertsEnv.counts;
    let critical = 0;
    let warning = 0;
    let advisory = 0;
    for (const a of alerts) {
      if (a.severity === "critical") critical++;
      else if (a.severity === "warning") warning++;
      else advisory++;
    }
    return { critical, warning, advisory };
  }, [alerts, alertsEnv]);

  const featuredHubs = useMemo(() => {
    if (allHubs.length === 0) return [];
    const byId = new Map(allHubs.map((h) => [h.id, h]));
    return FEATURED_HUB_IDS.map((id) => byId.get(id)).filter(
      (h): h is GlobalHubWeather => Boolean(h)
    );
  }, [allHubs]);

  const extremes = useMemo(() => {
    if (allHubs.length === 0) return null;
    const warmest = [...allHubs].sort((a, b) => b.temperatureC - a.temperatureC)[0];
    const coolest = [...allHubs].sort((a, b) => a.temperatureC - b.temperatureC)[0];
    const worstAqi =
      allHubs
        .filter((h) => h.usAqi !== null)
        .sort((a, b) => (b.usAqi ?? 0) - (a.usAqi ?? 0))[0] ?? null;
    return { warmest, coolest, worstAqi };
  }, [allHubs]);

  const eventMarkers = useMemo(
    () =>
      events.slice(0, 30).map((e) => ({
        id: e.id,
        lat: e.lat,
        lng: e.lng,
        label: e.title,
        sublabel: `${e.category} · ${formatRelativeTime(e.date)}`,
        color: e.category.toLowerCase().includes("wildfire") ? "#fb923c" : "#f43f5e",
      })),
    [events]
  );

  const seismicMarkers = useMemo(
    () =>
      quakes.slice(0, 45).map((q) => ({
        id: q.id,
        lat: q.lat,
        lng: q.lng,
        label: q.title,
        sublabel: `Depth ${q.depthKm} km · ${formatRelativeTime(q.time)}`,
        color: q.magnitude >= 5.5 ? "#ef4444" : q.magnitude >= 4.0 ? "#f97316" : "#facc15",
      })),
    [quakes]
  );

  const maxQuakeMag = useMemo(
    () => quakes.reduce((max, q) => Math.max(max, q.magnitude), 0),
    [quakes]
  );

  const selectedEvent = useMemo(
    () => (selectedEventId ? events.find((e) => e.id === selectedEventId) ?? null : null),
    [events, selectedEventId]
  );

  const selectedQuake = useMemo(
    () => (selectedQuakeId ? quakes.find((q) => q.id === selectedQuakeId) ?? null : null),
    [quakes, selectedQuakeId]
  );

  const focusEvent = (ev: NaturalEvent) => {
    setSelectedQuakeId(null);
    setSelectedEventId(ev.id);
    setMapView({ center: [ev.lng, ev.lat], zoom: 5.5 });
  };

  const focusQuake = (q: EarthquakeEvent) => {
    setSelectedEventId(null);
    setSelectedQuakeId(q.id);
    setMapView({ center: [q.lng, q.lat], zoom: 6 });
  };

  const resetMapView = () => {
    setSelectedEventId(null);
    setSelectedQuakeId(null);
    setMapView(DEFAULT_MAP_VIEW);
  };

  const exportBriefing = (format: "md" | "json") => {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const input = {
      scopeTitle: "Global Intelligence Briefing",
      alerts,
      alertsNote: alertsEnv?.meta.note,
      latestNews: news.slice(0, 10),
      quakes,
      spaceWeather: sw,
      hubs: allHubs,
      naturalEventsCount: events.length,
      countriesCount: countries.length,
      worldPopulation: totalPopulation,
      iss,
    };
    if (format === "md") {
      downloadTextFile(
        `atlas-prime-briefing-${stamp}.md`,
        buildBriefingMarkdown(input),
        "text/markdown;charset=utf-8"
      );
    } else {
      downloadTextFile(
        `atlas-prime-briefing-${stamp}.json`,
        buildBriefingJson(input),
        "application/json;charset=utf-8"
      );
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Command Center
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight">
            Global Intelligence Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Unified real-time telemetry, seismic monitoring, NOAA space weather, 48-city climate data, and verified India &amp; global news feeds.
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10px] text-cyan-200">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span aria-live="polite">
              {prefs.refreshIntervalSec === 0
                ? "Auto-refresh: Manual"
                : `Auto-refresh: ${prefs.refreshIntervalSec}s · Next sync ${countdownLabel}`}
              {lastUpdatedLabel ? ` · Updated ${lastUpdatedLabel}` : ""}
            </span>
          </div>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => exportBriefing("md")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <FileText className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            Briefing .MD
          </button>
          <button
            type="button"
            onClick={() => exportBriefing("json")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            Briefing JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <Printer className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Print / PDF
          </button>
          <Link
            href="/globe"
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
          >
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            Launch 3D Globe
          </Link>
          <Link
            href="/weather"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <Radio className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Live Radar
          </Link>
          <Link
            href="/compare"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            Compare Locations
          </Link>
        </div>
      </div>

      {/* Live Critical Alerts & Breaking News Banner */}
      <section
        aria-label="Live active alerts and breaking news"
        className="glass-panel rounded-2xl p-4 space-y-3 border-amber-400/20"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {alerts.length > 0 ? (
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-white">
              Live Alerts &amp; Breaking Signals
            </h2>
            <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] text-rose-200">
              {alertCounts.critical} Critical
            </span>
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-200">
              {alertCounts.warning} Warning
            </span>
            <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
              {alertCounts.advisory} Advisory
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <ProvenanceBadge status={alertsEnv?.meta.status ?? "UNAVAILABLE"} />
            <Link href="/news" className="text-cyan-300 hover:underline inline-flex items-center gap-1">
              Full Newsroom <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {alerts.length > 0 ? (
          <div className="grid gap-2.5 md:grid-cols-3">
            {alerts.slice(0, 3).map((alert) => {
              const inner = (
                <>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="inline-flex items-center gap-1.5 text-slate-200 truncate">
                      <AlertDomainIcon domain={alert.domain} />
                      <span className="uppercase">{alert.severity}</span>
                      <span>· {alert.metricLabel}</span>
                    </span>
                    {alert.external ? (
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-white line-clamp-2 leading-snug">
                    {alert.title}
                  </p>
                  <p className="mt-1 text-[10px] font-mono text-slate-400">
                    {alert.source} · {formatRelativeTime(alert.timestamp)}
                  </p>
                </>
              );

              return alert.external ? (
                <a
                  key={alert.id}
                  href={alert.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn("block rounded-xl border p-3 transition", alertSeverityStyle(alert.severity))}
                >
                  {inner}
                </a>
              ) : (
                <Link
                  key={alert.id}
                  href={alert.href}
                  className={cn("block rounded-xl border p-3 transition", alertSeverityStyle(alert.severity))}
                >
                  {inner}
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            {alertsEnv
              ? "All monitored seismic, air quality, space weather, natural event, and breaking news feeds are currently quiet."
              : "Syncing live alert feeds…"}
          </p>
        )}
      </section>

      {/* Synchronized World Clocks */}
      <WorldClockBar />

      {/* 6-KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">World Population</span>
            <Users className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {loadingCountries ? "…" : totalPopulation > 0 ? formatCompactNumber(totalPopulation, 2) : "Unavailable"}
          </p>
          <div className="mt-2">
            <ProvenanceBadge status={countriesEnv?.meta.status ?? "SAMPLE"} source="World Bank" />
          </div>
        </div>

        <Link href="/countries" className="glass-panel glass-panel-hover rounded-2xl p-4 block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Nations Tracked</span>
            <Globe2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {loadingCountries ? "…" : countries.length || "Unavailable"}
          </p>
          <div className="mt-2">
            <ProvenanceBadge status={countriesEnv?.meta.status ?? "SAMPLE"} source="UN / ISO" />
          </div>
        </Link>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Natural Events</span>
            <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {newsBundle ? events.length : "…"}
          </p>
          <div className="mt-2">
            <ProvenanceBadge status={newsBundle?.events.meta.status ?? "SAMPLE"} source="NASA EONET" />
          </div>
        </div>

        <Link href="/news?tab=seismic" className="glass-panel glass-panel-hover rounded-2xl p-4 block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Earthquakes (M2.5+ 24h)</span>
            <Activity className="h-4 w-4 text-orange-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {quakesEnv ? quakes.length : "…"}
          </p>
          <div className="mt-2">
            <ProvenanceBadge
              status={quakesEnv?.meta.status ?? "SAMPLE"}
              source={quakes.length > 0 ? `Max M${maxQuakeMag.toFixed(1)}` : "USGS"}
            />
          </div>
        </Link>

        <Link href="/satellites" className="glass-panel glass-panel-hover rounded-2xl p-4 block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Solar Kp Index</span>
            <Sun className="h-4 w-4 text-yellow-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {sw ? (sw.estimatedKp?.toFixed(2) ?? sw.kpIndex ?? "—") : "…"}
          </p>
          <div className="mt-2">
            <ProvenanceBadge
              status={spaceWeatherEnv?.meta.status ?? "SAMPLE"}
              source={sw ? sw.geomagneticLevel : "NOAA SWPC"}
            />
          </div>
        </Link>

        <Link href="/satellites" className="min-w-0 glass-panel glass-panel-hover rounded-2xl p-4 block">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">ISS Live Altitude</span>
            <Orbit className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono text-white">
            {iss ? `${iss.altitudeKm.toFixed(1)} km` : "Unavailable"}
          </p>
          <div className="mt-2">
            <ProvenanceBadge status={issEnv?.meta.status ?? "SAMPLE"} source={iss ? formatCoords(iss.latitude, iss.longitude) : "Orbital"} />
          </div>
        </Link>
      </div>

      {/* Main Grid: Dual Events/Seismic Map + Regional Population Chart */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7 glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                {mapLayer === "events" ? "Active Geographic Events" : "Live Global Earthquakes (M2.5+)"}
              </h2>
              <p className="text-xs text-slate-400">
                {mapLayer === "events"
                  ? "Wildfires, storms, volcanic & ice events via NASA EONET v3 · Click any dot or card to zoom"
                  : "Real-time seismic epicenters from USGS Earthquake Hazards Program · Click any dot or card to zoom"}
              </p>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2">
              {(selectedEvent || selectedQuake || mapView.zoom > 2) && (
                <button
                  type="button"
                  onClick={resetMapView}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-mono text-cyan-200 hover:bg-cyan-500/20"
                >
                  Reset Zoom
                </button>
              )}
              <div className="inline-flex rounded-lg border border-white/12 bg-[#050c1a] p-0.5 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => {
                    setMapLayer("events");
                    setSelectedQuakeId(null);
                  }}
                  aria-pressed={mapLayer === "events"}
                  className={cn(
                    "rounded-md px-2.5 py-1 transition",
                    mapLayer === "events" ? "bg-rose-500/20 text-rose-200" : "text-slate-400 hover:text-white"
                  )}
                >
                  Events ({events.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMapLayer("seismic");
                    setSelectedEventId(null);
                  }}
                  aria-pressed={mapLayer === "seismic"}
                  className={cn(
                    "rounded-md px-2.5 py-1 transition",
                    mapLayer === "seismic" ? "bg-orange-500/20 text-orange-200" : "text-slate-400 hover:text-white"
                  )}
                >
                  Seismic ({quakes.length})
                </button>
              </div>
              {mapLayer === "seismic" && (
                <button
                  type="button"
                  onClick={() => setShowPlates((v) => !v)}
                  aria-pressed={showPlates}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[11px] font-mono transition",
                    showPlates
                      ? "border-orange-400/55 bg-orange-500/20 text-orange-200"
                      : "border-white/12 bg-[#050c1a] text-slate-400 hover:text-white"
                  )}
                >
                  Plates
                </button>
              )}
            </div>
          </div>

          <WorldMap
            markers={mapLayer === "events" ? eventMarkers : seismicMarkers}
            center={mapView.center}
            zoom={mapView.zoom}
            zoomOnMarkerClick
            markerClickZoom={mapLayer === "seismic" ? 6 : 5.5}
            showTectonicPlates={mapLayer === "seismic" && showPlates}
            height="340px"
            onSelectMarker={(m) => {
              if (mapLayer === "events") {
                const ev = events.find((item) => item.id === m.id);
                if (ev) focusEvent(ev);
              } else {
                const q = quakes.find((item) => item.id === m.id);
                if (q) focusQuake(q);
              }
            }}
          />

          {/* Selected Dot Info Inspector */}
          {selectedEvent && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/[0.08] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-rose-200 uppercase">
                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{selectedEvent.category}</span>
                    <span>· {formatCoords(selectedEvent.lat, selectedEvent.lng)}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-white">{selectedEvent.title}</p>
                  <p className="mt-0.5 text-[11px] font-mono text-slate-300">
                    Updated {formatRelativeTime(selectedEvent.date)} ({new Date(selectedEvent.date).toUTCString()})
                    {selectedEvent.magnitudeValue !== null && selectedEvent.magnitudeValue !== undefined
                      ? ` · ${selectedEvent.magnitudeValue} ${selectedEvent.magnitudeUnit ?? ""}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetMapView}
                  aria-label="Close event details"
                  className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-medium">
                <Link
                  href={`/globe?lat=${selectedEvent.lat}&lng=${selectedEvent.lng}&name=${encodeURIComponent(selectedEvent.title)}`}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                >
                  Open in 3D Globe <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
                {selectedEvent.sourceUrl && (
                  <a
                    href={selectedEvent.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-200 hover:text-white"
                  >
                    NASA Source <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          )}

          {selectedQuake && (
            <div className="rounded-xl border border-orange-400/45 bg-orange-500/[0.09] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-orange-200 uppercase">
                    <Activity className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>M {selectedQuake.magnitude.toFixed(1)}</span>
                    <span>· Depth {selectedQuake.depthKm.toFixed(1)} km</span>
                    <span>· {formatCoords(selectedQuake.lat, selectedQuake.lng)}</span>
                    {selectedQuake.tsunami && (
                      <span className="rounded border border-rose-400/50 bg-rose-500/20 px-1.5 py-0.5 text-rose-100">
                        Tsunami Alert
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-white">{selectedQuake.place}</p>
                  <p className="mt-0.5 text-[11px] font-mono text-slate-300">
                    {formatRelativeTime(selectedQuake.time)} ({new Date(selectedQuake.time).toUTCString()})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetMapView}
                  aria-label="Close earthquake details"
                  className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-medium">
                <Link
                  href={`/globe?lat=${selectedQuake.lat}&lng=${selectedQuake.lng}&name=${encodeURIComponent(selectedQuake.place)}`}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                >
                  Open in 3D Globe <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
                <a
                  href={selectedQuake.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-200 hover:text-white"
                >
                  USGS Report <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          )}

          {mapLayer === "events" && events.length > 0 ? (
            <ul aria-label="Recent geographic events" className="grid gap-2 sm:grid-cols-2">
              {events.slice(0, 6).map((e) => (
                <li key={e.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => focusEvent(e)}
                    className={cn(
                      "w-full text-left rounded-lg border px-3 py-2 transition hover:border-rose-400/50 hover:bg-rose-500/[0.08]",
                      selectedEventId === e.id
                        ? "border-rose-400/60 bg-rose-500/[0.12]"
                        : "border-white/[0.08] bg-white/[0.02]"
                    )}
                  >
                    <p className="text-xs font-medium text-white truncate">{e.title}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {e.category} · {formatRelativeTime(e.date)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          ) : mapLayer === "seismic" && quakes.length > 0 ? (
            <ul aria-label="Recent seismic epicenters" className="grid gap-2 sm:grid-cols-2">
              {quakes.slice(0, 6).map((q) => (
                <li key={q.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => focusQuake(q)}
                    className={cn(
                      "w-full text-left rounded-lg border px-3 py-2 transition hover:border-orange-400/50 hover:bg-orange-500/[0.08]",
                      selectedQuakeId === q.id
                        ? "border-orange-400/60 bg-orange-500/[0.12]"
                        : "border-white/[0.08] bg-white/[0.02]"
                    )}
                  >
                    <p className="text-xs font-medium text-white truncate">
                      <span className="font-mono text-orange-300 mr-1.5">M {q.magnitude.toFixed(1)}</span>
                      {q.place}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400">
                      Depth {q.depthKm} km · {formatRelativeTime(q.time)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="min-w-0 lg:col-span-5 glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">Population by Region (Millions)</h2>
              <p className="text-xs text-slate-400">Computed live from World Bank &amp; Profiles dataset</p>
            </div>
            <ProvenanceBadge status={countriesEnv?.meta.status ?? "SAMPLE"} />
          </div>
          <TelemetryChart
            data={regionChartData}
            series={[{ key: "population", name: "Population (M)", color: "#22d3ee" }]}
            type="bar"
            height={280}
            tooltipFormatter={(v) => `${v.toLocaleString()}M`}
          />
          <Link
            href="/countries"
            className="no-print inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 self-end"
          >
            Explore all countries <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Global Hub Weather (48 major world cities API) + Latest News */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5 glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <CloudSun className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                Global Hub Weather
              </h2>
              {extremes && (
                <p className="mt-0.5 text-[10px] font-mono text-slate-400">
                  Hot: <span className="text-orange-300">{extremes.warmest.name} {extremes.warmest.temperatureC.toFixed(0)}°C</span> · Cold:{" "}
                  <span className="text-sky-300">{extremes.coolest.name} {extremes.coolest.temperatureC.toFixed(0)}°C</span>
                  {extremes.worstAqi ? (
                    <> · Peak AQI: <span className="text-rose-300">{extremes.worstAqi.name} ({extremes.worstAqi.usAqi})</span></>
                  ) : null}
                </p>
              )}
            </div>
            <Link href="/weather" className="no-print text-xs text-cyan-300 hover:text-cyan-200 shrink-0">
              All {allHubs.length || 48} Cities →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {featuredHubs.map((hub) => (
              <Link
                key={hub.id}
                href={`/weather?lat=${hub.lat}&lng=${hub.lng}&name=${encodeURIComponent(hub.name)}&country=${encodeURIComponent(hub.country)}`}
                className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 hover:border-cyan-400/40 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{hub.name}</span>
                  <span className={cn("rounded border px-1.5 py-0.5 text-[9px] font-mono shrink-0", aqiChipClass(hub.usAqi))}>
                    AQI {hub.usAqi ?? "—"}
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-mono font-bold text-cyan-300">
                  {hub.temperatureC.toFixed(1)}°C
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                  {hub.condition} · {hub.humidityPct}% RH
                </p>
              </Link>
            ))}
            {!hubsEnv && (
              <p className="text-xs text-slate-400 col-span-2">Loading live Open-Meteo city network…</p>
            )}
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Latest Verified News
            </h2>
            <div className="flex items-center gap-3">
              <ProvenanceBadge status={newsBundle?.news.meta.status ?? "SAMPLE"} source="24 RSS Feeds" />
              <Link href="/news" className="no-print text-xs text-cyan-300 hover:text-cyan-200">
                All feeds →
              </Link>
            </div>
          </div>

          {news.length > 0 ? (
            <ul className="divide-y divide-white/[0.06]">
              {news.slice(0, 6).map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-white group-hover:text-cyan-300 transition-colors">
                        {item.title}
                      </p>
                      <p className="mt-1 text-[11px] font-mono text-slate-400">
                        <span className="text-cyan-400">{item.category}</span>
                        {item.region === "India" && (
                          <span className="ml-1.5 rounded border border-amber-400/35 bg-amber-500/10 px-1 py-0.5 text-[9px] text-amber-200">
                            India
                          </span>
                        )}{" "}
                        · {item.source} ·{" "}
                        <span title={new Date(item.publishedAt).toUTCString()}>
                          {formatRelativeTime(item.publishedAt)}
                        </span>
                      </p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-cyan-300" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
              {newsBundle ? newsBundle.news.meta.note : "Loading verified live RSS syndication…"}
            </div>
          )}
        </div>
      </div>

      {/* System Feed Health */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm font-medium text-white">
          <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>Data Feed Provenance Status</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <ProvenanceBadge status={countriesEnv?.meta.status ?? "SAMPLE"} source="World Bank" />
          <ProvenanceBadge status={newsBundle?.events.meta.status ?? "SAMPLE"} source="NASA EONET" />
          <ProvenanceBadge status={quakesEnv?.meta.status ?? "SAMPLE"} source="USGS Seismic" />
          <ProvenanceBadge status={alertsEnv?.meta.status ?? "SAMPLE"} source="UN/EC GDACS" />
          <ProvenanceBadge status={spaceWeatherEnv?.meta.status ?? "SAMPLE"} source="NOAA SWPC" />
          <ProvenanceBadge status={hubsEnv?.meta.status ?? "SAMPLE"} source="Open-Meteo 48-Cities" />
          <ProvenanceBadge status={newsBundle?.news.meta.status ?? "SAMPLE"} source="24 Verified RSS" />
          <ProvenanceBadge status={issEnv?.meta.status ?? "SAMPLE"} source="WhereTheISS" />
        </div>
      </div>
    </div>
  );
}
