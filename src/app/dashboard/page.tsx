"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  CloudSun,
  Flame,
  Globe2,
  Newspaper,
  Orbit,
  Radio,
  Sun,
  Users,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { WorldClockBar } from "@/components/layout/WorldClockBar";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { WorldMap } from "@/components/maps/WorldMap";
import { formatCompactNumber, formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type {
  ApiEnvelope,
  CountrySummary,
  EarthquakeEvent,
  GlobalHubWeather,
  IssTelemetry,
  NaturalEvent,
  NewsItem,
  SpaceWeatherSummary,
} from "@/types";

const FEATURED_HUB_IDS = ["new-delhi", "london", "new-york", "tokyo", "sydney", "singapore"];

function aqiChipClass(aqi: number | null): string {
  if (aqi === null) return "border-white/10 text-slate-400";
  if (aqi > 200) return "border-rose-500/45 bg-rose-500/15 text-rose-200";
  if (aqi > 150) return "border-orange-400/45 bg-orange-500/15 text-orange-200";
  if (aqi > 100) return "border-amber-400/45 bg-amber-500/15 text-amber-200";
  return "border-emerald-400/35 bg-emerald-500/10 text-emerald-200";
}

export default function DashboardPage() {
  const [mapLayer, setMapLayer] = useState<"events" | "seismic">("events");

  const { data: countriesEnv, isLoading: loadingCountries } = useQuery<ApiEnvelope<CountrySummary[]>>({
    queryKey: ["countries-all"],
    queryFn: async () => (await fetch("/api/countries")).json(),
    staleTime: 10 * 60_000,
  });

  const { data: newsBundle } = useQuery<{
    news: ApiEnvelope<NewsItem[]>;
    events: ApiEnvelope<NaturalEvent[]>;
  }>({
    queryKey: ["dashboard-news-events"],
    queryFn: async () => (await fetch("/api/news")).json(),
    staleTime: 5 * 60_000,
  });

  const { data: quakesEnv } = useQuery<ApiEnvelope<EarthquakeEvent[]>>({
    queryKey: ["dashboard-seismic"],
    queryFn: async () => (await fetch("/api/seismic?mag=2.5&period=day")).json(),
    staleTime: 2 * 60_000,
  });

  const { data: issEnv } = useQuery<ApiEnvelope<IssTelemetry | null>>({
    queryKey: ["iss-live"],
    queryFn: async () => (await fetch("/api/space?only=iss")).json(),
    refetchInterval: 20_000,
  });

  const { data: spaceWeatherEnv } = useQuery<ApiEnvelope<SpaceWeatherSummary | null>>({
    queryKey: ["dashboard-space-weather"],
    queryFn: async () => (await fetch("/api/space?only=weather")).json(),
    staleTime: 2 * 60_000,
  });

  const { data: hubsEnv } = useQuery<ApiEnvelope<GlobalHubWeather[]>>({
    queryKey: ["global-weather-hubs"],
    queryFn: async () => (await fetch("/api/weather/hubs")).json(),
    staleTime: 5 * 60_000,
  });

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
  const news = newsBundle?.news.data ?? [];
  const iss = issEnv?.data ?? null;
  const sw = spaceWeatherEnv?.data ?? null;
  const allHubs = useMemo(() => hubsEnv?.data ?? [], [hubsEnv]);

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
    const worstAqi = allHubs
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

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Command Center
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight">
            Global Intelligence Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Unified real-time telemetry, seismic monitoring, NOAA space weather, 16-hub climate data, and verified news feeds.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/globe"
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
          >
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            Launch 3D Globe
          </Link>
          <Link
            href="/weather"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <Radio className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Live Radar
          </Link>
          <Link
            href="/compare"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            Compare Locations
          </Link>
        </div>
      </div>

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
              source={quakes[0] ? `Max M${quakes[0].magnitude.toFixed(1)}` : "USGS"}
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

        <Link href="/satellites" className="glass-panel glass-panel-hover rounded-2xl p-4 block">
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
        <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                {mapLayer === "events" ? "Active Geographic Events" : "Live Global Earthquakes (M2.5+)"}
              </h2>
              <p className="text-xs text-slate-400">
                {mapLayer === "events"
                  ? "Wildfires, storms, volcanic & ice events via NASA EONET v3"
                  : "Real-time seismic epicenters from USGS Earthquake Hazards Program"}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-white/12 bg-[#050c1a] p-0.5 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setMapLayer("events")}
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
                onClick={() => setMapLayer("seismic")}
                aria-pressed={mapLayer === "seismic"}
                className={cn(
                  "rounded-md px-2.5 py-1 transition",
                  mapLayer === "seismic" ? "bg-orange-500/20 text-orange-200" : "text-slate-400 hover:text-white"
                )}
              >
                Seismic ({quakes.length})
              </button>
            </div>
          </div>

          <WorldMap
            markers={mapLayer === "events" ? eventMarkers : seismicMarkers}
            height="320px"
          />

          {mapLayer === "events" && events.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {events.slice(0, 4).map((e) => (
                <li key={e.id} className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
                  <p className="text-xs font-medium text-white truncate">{e.title}</p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {e.category} · {formatRelativeTime(e.date)}
                  </p>
                </li>
              ))}
            </ul>
          ) : mapLayer === "seismic" && quakes.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {quakes.slice(0, 4).map((q) => (
                <li key={q.id} className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2">
                  <p className="text-xs font-medium text-white truncate">
                    <span className="font-mono text-orange-300 mr-1.5">M {q.magnitude.toFixed(1)}</span>
                    {q.place}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">
                    Depth {q.depthKm} km · {formatRelativeTime(q.time)}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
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
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 self-end"
          >
            Explore all countries <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Global Hub Weather (Batch 16-hub API) + Latest News */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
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
            <Link href="/weather" className="text-xs text-cyan-300 hover:text-cyan-200 shrink-0">
              All 16 Hubs →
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
              <p className="text-xs text-slate-400 col-span-2">Loading live Open-Meteo hub network…</p>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Latest Verified News
            </h2>
            <div className="flex items-center gap-3">
              <ProvenanceBadge status={newsBundle?.news.meta.status ?? "SAMPLE"} source="RSS Feeds" />
              <Link href="/news" className="text-xs text-cyan-300 hover:text-cyan-200">
                All feeds →
              </Link>
            </div>
          </div>

          {news.length > 0 ? (
            <ul className="divide-y divide-white/[0.06]">
              {news.slice(0, 5).map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-white group-hover:text-cyan-300 transition-colors">
                        {item.title}
                      </p>
                      <p className="mt-1 text-[11px] font-mono text-slate-400">
                        <span className="text-cyan-400">{item.category}</span> · {item.source} · {formatRelativeTime(item.publishedAt)}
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
          <ProvenanceBadge status={spaceWeatherEnv?.meta.status ?? "SAMPLE"} source="NOAA SWPC" />
          <ProvenanceBadge status={hubsEnv?.meta.status ?? "SAMPLE"} source="Open-Meteo 16-Hubs" />
          <ProvenanceBadge status={newsBundle?.news.meta.status ?? "SAMPLE"} source="Public RSS" />
          <ProvenanceBadge status={issEnv?.meta.status ?? "SAMPLE"} source="WhereTheISS" />
        </div>
      </div>
    </div>
  );
}
