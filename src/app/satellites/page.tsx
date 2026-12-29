"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ExternalLink,
  Flame,
  Globe2,
  Orbit,
  Radio,
  Rocket,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { WorldMap } from "@/components/maps/WorldMap";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { estimateNextIssPass } from "@/lib/utilities/orbital";
import { formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type {
  ApiEnvelope,
  IssTelemetry,
  SatelliteCatalogEntry,
  SpaceLaunch,
  SpaceWeatherSummary,
} from "@/types";

const GROUPS = [
  { id: "stations", label: "Space Stations" },
  { id: "weather", label: "Weather Satellites" },
  { id: "science", label: "Science Missions" },
  { id: "gps-ops", label: "GPS Constellation" },
  { id: "visual", label: "Brightest Objects" },
];

type CatalogSort = "name" | "alt-asc" | "alt-desc" | "inclination";

function orbitRegime(sat: SatelliteCatalogEntry): { label: string; cls: string } {
  if (sat.eccentricity > 0.25) {
    return { label: "HEO", cls: "border-purple-400/40 bg-purple-500/15 text-purple-200" };
  }
  if (sat.approxAltitudeKm >= 34_000 && sat.approxAltitudeKm <= 37_500) {
    return { label: "GEO", cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" };
  }
  if (sat.approxAltitudeKm >= 2_000) {
    return { label: "MEO", cls: "border-sky-400/40 bg-sky-500/15 text-sky-200" };
  }
  return { label: "LEO", cls: "border-cyan-400/40 bg-cyan-500/15 text-cyan-200" };
}

function formatCountdown(netIso: string, nowMs: number | null): string {
  if (!netIso || nowMs === null) return "TBD";
  const target = Date.parse(netIso);
  if (!Number.isFinite(target)) return "TBD";
  const diffSec = Math.round((target - nowMs) / 1000);
  if (diffSec <= 0) return formatRelativeTime(netIso);
  const d = Math.floor(diffSec / 86400);
  const h = Math.floor((diffSec % 86400) / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  if (d > 0) return `T−${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  return `T−${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function kpToneClass(kp: number | null): string {
  if (kp === null) return "text-slate-400";
  if (kp >= 6) return "text-rose-300";
  if (kp >= 5) return "text-orange-300";
  if (kp >= 4) return "text-amber-300";
  return "text-emerald-300";
}

export default function SatellitesPage() {
  const { prefs, refreshIntervalMs } = usePreferences();
  const [group, setGroup] = useState("stations");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<CatalogSort>("name");
  const [showTerminator, setShowTerminator] = useState(true);
  const [showFootprint, setShowFootprint] = useState(true);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const init = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(init);
      clearInterval(id);
    };
  }, []);

  const { data, isLoading } = useQuery<{
    iss: ApiEnvelope<IssTelemetry | null>;
    orbitTrack?: ApiEnvelope<Array<Array<[number, number]>>>;
    spaceWeather?: ApiEnvelope<SpaceWeatherSummary | null>;
    catalog: ApiEnvelope<SatelliteCatalogEntry[]>;
    launches: ApiEnvelope<SpaceLaunch[]>;
  }>({
    queryKey: ["space-bundle", group],
    queryFn: async () => (await fetch(`/api/space?group=${encodeURIComponent(group)}`)).json(),
    refetchInterval: refreshIntervalMs,
  });

  const iss = data?.iss.data ?? null;
  const orbitSegments = useMemo(() => data?.orbitTrack?.data ?? [], [data?.orbitTrack?.data]);
  const spaceWeather = data?.spaceWeather?.data ?? null;
  const catalog = useMemo(() => data?.catalog.data ?? [], [data]);
  const launches = data?.launches.data ?? [];

  const passEstimate = useMemo(
    () =>
      estimateNextIssPass(
        prefs.homeCity.lat,
        prefs.homeCity.lng,
        orbitSegments,
        iss?.altitudeKm ?? 420
      ),
    [prefs.homeCity.lat, prefs.homeCity.lng, orbitSegments, iss?.altitudeKm]
  );

  const filteredCatalog = useMemo(() => {
    const q = query.toLowerCase();
    const list = catalog.filter(
      (s) => s.name.toLowerCase().includes(q) || String(s.noradId).includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === "alt-asc") return a.approxAltitudeKm - b.approxAltitudeKm;
      if (sortBy === "alt-desc") return b.approxAltitudeKm - a.approxAltitudeKm;
      if (sortBy === "inclination") return b.inclinationDeg - a.inclinationDeg;
      return a.name.localeCompare(b.name);
    });
  }, [catalog, query, sortBy]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Orbital &amp; Space Domain
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Orbit className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Satellites &amp; Space Exploration
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Live ISS telemetry with 95-minute predicted ground track, NOAA solar weather, CelesTrak GP catalogs, and launch countdowns.
          </p>
        </div>
        <ProvenanceBadge status={data?.iss.meta.status ?? "SAMPLE"} source="Civil Open Telemetry" />
      </div>

      {/* Transparency banner */}
      <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] px-4 py-3 flex items-start gap-2.5 text-xs text-sky-200/90">
        <ShieldAlert className="h-4 w-4 shrink-0 text-sky-400 mt-0.5" aria-hidden="true" />
        <p>
          Public Data Notice: All orbital entries and solar metrics come exclusively from open civil catalogs (WhereTheISS, NOAA SWPC, CelesTrak GP JSON, and Launch Library 2). ATLAS PRIME does not access or claim access to classified imagery or defense tracking networks.
        </p>
      </div>

      {/* Live NOAA SWPC Space Weather Strip */}
      <section aria-label="Live space weather telemetry" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-400 inline-flex items-center gap-1.5">
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            Live Space Weather
          </h2>
          <ProvenanceBadge
            status={data?.spaceWeather?.meta.status ?? "SAMPLE"}
            source="NOAA SWPC"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Planetary Kp Index</span>
              <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            </div>
            <p className={cn("mt-1.5 font-mono text-2xl font-bold", kpToneClass(spaceWeather?.estimatedKp ?? spaceWeather?.kpIndex ?? null))}>
              {spaceWeather?.estimatedKp !== null && spaceWeather?.estimatedKp !== undefined
                ? spaceWeather.estimatedKp.toFixed(2)
                : spaceWeather?.kpIndex ?? "—"}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              {spaceWeather?.geomagneticLevel ?? "Loading NOAA telemetry…"}
            </p>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Solar Wind Speed</span>
              <Flame className="h-4 w-4 text-orange-400" aria-hidden="true" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-white">
              {spaceWeather?.solarWindKms !== null && spaceWeather?.solarWindKms !== undefined
                ? `${Math.round(spaceWeather.solarWindKms)} km/s`
                : "—"}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400">Proton bulk flow</p>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>10.7cm Solar Flux</span>
              <Radio className="h-4 w-4 text-sky-400" aria-hidden="true" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-cyan-300">
              {spaceWeather?.solarFluxSfu !== null && spaceWeather?.solarFluxSfu !== undefined
                ? `${Math.round(spaceWeather.solarFluxSfu)} sfu`
                : "—"}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400">F10.7 radio index</p>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Aurora Outlook</span>
              <Sparkles className="h-4 w-4 text-indigo-400" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-white">
              {spaceWeather?.auroraOutlook ?? "Awaiting Kp reading"}
            </p>
            <p className="mt-1 font-mono text-[10px] text-slate-500">
              {spaceWeather?.updatedAt ? `NOAA ${spaceWeather.updatedAt.slice(11, 16)} UTC` : "Auto-sync active"}
            </p>
          </div>
        </div>
      </section>

      {/* ISS Live Map & Telemetry */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 glass-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                ISS Live Position &amp; 95-Min Predicted Ground Track
              </h2>
              <p className="text-[11px] text-slate-400">
                Antimeridian-split sinusoidal arc, real-time night hemisphere terminator, and ~2,200 km radio visibility footprint.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowTerminator((v) => !v)}
                aria-pressed={showTerminator}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-mono transition",
                  showTerminator
                    ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                    : "border-white/12 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                Day / Night
              </button>
              <button
                type="button"
                onClick={() => setShowFootprint((v) => !v)}
                aria-pressed={showFootprint}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-mono transition",
                  showFootprint
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                    : "border-white/12 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                ISS Footprint
              </button>
              {iss && (
                <Link
                  href={`/globe?lat=${iss.latitude.toFixed(4)}&lng=${iss.longitude.toFixed(4)}&name=${encodeURIComponent("ISS (Zarya)")}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                  3D Globe
                </Link>
              )}
              <ProvenanceBadge status={data?.iss.meta.status ?? "SAMPLE"} source="WhereTheISS" />
            </div>
          </div>
          <WorldMap
            center={iss ? [iss.longitude, iss.latitude] : [0, 20]}
            zoom={1.85}
            height="360px"
            routeSegments={orbitSegments}
            showTerminator={showTerminator}
            issFootprint={
              showFootprint && iss
                ? { lat: iss.latitude, lng: iss.longitude, altitudeKm: iss.altitudeKm }
                : null
            }
            markers={
              iss
                ? [
                    {
                      id: "iss",
                      lat: iss.latitude,
                      lng: iss.longitude,
                      label: "International Space Station (ISS)",
                      sublabel: `Alt ${iss.altitudeKm.toFixed(1)} km · ${Math.round(iss.velocityKmh).toLocaleString()} km/h`,
                      color: "#38bdf8",
                    },
                  ]
                : []
            }
          />
          {passEstimate && (
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-emerald-200">
                Closest Pass Estimate for <strong>{prefs.homeCity.name}</strong>:{" "}
                {passEstimate.inLineOfSight ? "In line-of-sight range now!" : `~${passEstimate.estimatedMinutes} min`} ·{" "}
                {passEstimate.minDistanceKm.toLocaleString()} km ({passEstimate.compassDirection})
              </span>
              <Link href="/settings" className="text-cyan-300 hover:underline">
                Change city →
              </Link>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-400">
              NORAD ID 25544
            </span>
            <h2 className="mt-1 text-xl font-bold text-white">ISS Telemetry</h2>
            {iss ? (
              <dl className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs">
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <dt className="text-slate-500">Latitude</dt>
                  <dd className="mt-1 text-base text-white">{iss.latitude.toFixed(3)}°</dd>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <dt className="text-slate-500">Longitude</dt>
                  <dd className="mt-1 text-base text-white">{iss.longitude.toFixed(3)}°</dd>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <dt className="text-slate-500">Altitude</dt>
                  <dd className="mt-1 text-base text-cyan-300">{iss.altitudeKm.toFixed(1)} km</dd>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <dt className="text-slate-500">Velocity</dt>
                  <dd className="mt-1 text-base text-white">{Math.round(iss.velocityKmh).toLocaleString()} km/h</dd>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 col-span-2 flex items-center justify-between">
                  <dt className="text-slate-500">Footprint / Visibility</dt>
                  <dd className="text-emerald-300 capitalize">
                    {Math.round(iss.footprintKm).toLocaleString()} km · {iss.visibility}
                  </dd>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 col-span-2 flex items-center justify-between">
                  <dt className="text-slate-500">Sub-Solar Point</dt>
                  <dd className="text-amber-300">{formatCoords(iss.solarLat, iss.solarLon)}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-4 text-xs text-slate-400">
                {isLoading ? "Connecting to WhereTheISS…" : data?.iss.meta.note ?? "ISS telemetry temporarily unavailable."}
              </p>
            )}
          </div>
          <p className="text-[11px] font-mono text-slate-500">
            {iss ? `Coords: ${formatCoords(iss.latitude, iss.longitude)} · Auto-refreshes every 20s` : "Auto-retry active"}
          </p>
        </div>
      </div>

      {/* Satellite Catalog */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">Public Orbital Catalog</h2>
            <p className="text-xs text-slate-400">
              Keplerian altitude, orbital period, and LEO/MEO/GEO regime classification from CelesTrak GP JSON.
            </p>
          </div>
          <ProvenanceBadge status={data?.catalog.meta.status ?? "SAMPLE"} source="CelesTrak GP" />
        </div>

        <div className="flex flex-col xl:flex-row gap-3 justify-between">
          <div className="flex flex-wrap gap-1.5">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroup(g.id)}
                aria-pressed={group === g.id}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                  group === g.id
                    ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CatalogSort)}
              aria-label="Sort satellite catalog"
              className="rounded-lg border border-white/12 bg-[#050c1a] px-2.5 py-2 text-xs text-white focus:border-cyan-400"
            >
              <option value="name">Sort: Name (A–Z)</option>
              <option value="alt-asc">Sort: Lowest Altitude</option>
              <option value="alt-desc">Sort: Highest Altitude</option>
              <option value="inclination">Sort: Inclination</option>
            </select>
            <div className="relative max-w-xs w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <label htmlFor="sat-search" className="visually-hidden">Search satellites</label>
              <input
                id="sat-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or NORAD ID…"
                className="w-full rounded-lg border border-white/12 bg-black/40 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400"
              />
            </div>
          </div>
        </div>

        {filteredCatalog.length > 0 ? (
          <div className="atlas-table-wrapper max-h-[380px]" tabIndex={0} role="region" aria-label="Satellite catalog table">
            <table className="atlas-table w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono uppercase tracking-wider text-slate-400">
                  <th scope="col" className="px-3 py-2.5">Object</th>
                  <th scope="col" className="px-3 py-2.5">Regime</th>
                  <th scope="col" className="px-3 py-2.5">NORAD ID</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Est. Altitude</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Inclination</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Period</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Epoch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono">
                {filteredCatalog.map((s) => {
                  const regime = orbitRegime(s);
                  return (
                    <tr key={s.noradId} className="hover:bg-cyan-400/[0.04]">
                      <th scope="row" className="px-3 py-2.5 font-sans font-medium text-white">{s.name}</th>
                      <td className="px-3 py-2.5">
                        <span className={cn("rounded border px-1.5 py-0.5 text-[10px]", regime.cls)}>
                          {regime.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-cyan-300">{s.noradId}</td>
                      <td className="px-3 py-2.5 text-right text-slate-200">{s.approxAltitudeKm.toLocaleString()} km</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{s.inclinationDeg}°</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{s.periodMinutes} min</td>
                      <td className="px-3 py-2.5 text-right text-slate-500">{s.epoch.slice(0, 10)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-400 py-6 text-center">
            {isLoading ? "Loading CelesTrak catalog…" : data?.catalog.meta.note ?? "No satellites found."}
          </p>
        )}
      </div>

      {/* Upcoming Space Launches */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Rocket className="h-5 w-5 text-cyan-400 shrink-0" aria-hidden="true" />
            Upcoming Space Missions
          </h2>
          <ProvenanceBadge status={data?.launches.meta.status ?? "SAMPLE"} source="Launch Library 2" />
        </div>
        {launches.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {launches.map((l) => (
              <div key={l.id} className="min-w-0 glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
                    <span className="min-w-0 text-cyan-300 truncate">{l.status}</span>
                    <span className="rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-200 tabular-nums shrink-0">
                      {formatCountdown(l.net, nowMs)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-white break-words">{l.name}</h3>
                  <p className="mt-1 text-xs text-sky-300/80 break-words">{l.provider} · {l.rocket}</p>
                  <p className="mt-2 text-xs text-slate-400 line-clamp-3 break-words">{l.missionDescription}</p>
                </div>
                <div className="flex min-w-0 items-center justify-between gap-2 text-[11px] font-mono text-slate-500 border-t border-white/[0.06] pt-2.5">
                  <span className="min-w-0 truncate">{l.locationName}</span>
                  {l.url && (
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 shrink-0"
                    >
                      Details <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
            {data?.launches.meta.note ?? "Upcoming launch feed is temporarily unavailable."}
          </div>
        )}
      </div>
    </div>
  );
}
