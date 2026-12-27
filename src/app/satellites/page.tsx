"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Orbit, Rocket, Search, ShieldAlert } from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { WorldMap } from "@/components/maps/WorldMap";
import { formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, IssTelemetry, SatelliteCatalogEntry, SpaceLaunch } from "@/types";

const GROUPS = [
  { id: "stations", label: "Space Stations" },
  { id: "weather", label: "Weather Satellites" },
  { id: "science", label: "Science Missions" },
  { id: "visual", label: "Brightest Objects" },
];

export default function SatellitesPage() {
  const [group, setGroup] = useState("stations");
  const [query, setQuery] = useState("");
  const [track, setTrack] = useState<Array<[number, number]>>([]);

  const { data, isLoading } = useQuery<{
    iss: ApiEnvelope<IssTelemetry | null>;
    catalog: ApiEnvelope<SatelliteCatalogEntry[]>;
    launches: ApiEnvelope<SpaceLaunch[]>;
  }>({
    queryKey: ["space-bundle", group],
    queryFn: async () => {
      const res = await fetch(`/api/space?group=${encodeURIComponent(group)}`);
      const json = await res.json();
      const iss = json?.iss?.data as IssTelemetry | null;
      if (iss) {
        setTrack((prev) => {
          const next: Array<[number, number]> = [...prev, [iss.longitude, iss.latitude]];
          return next.slice(-24);
        });
      }
      return json;
    },
    refetchInterval: 20_000,
  });

  const iss = data?.iss.data ?? null;
  const catalog = useMemo(() => data?.catalog.data ?? [], [data]);
  const launches = data?.launches.data ?? [];

  const filteredCatalog = useMemo(
    () =>
      catalog.filter(
        (s) =>
          s.name.toLowerCase().includes(query.toLowerCase()) ||
          String(s.noradId).includes(query)
      ),
    [catalog, query]
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Orbital & Space Domain
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Orbit className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Satellites & Space Exploration
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Live civil orbital position tracking, CelesTrak GP ephemeris catalogs, and upcoming public launch schedules.
          </p>
        </div>
        <ProvenanceBadge status={data?.iss.meta.status ?? "SAMPLE"} source="Civil Open Telemetry" />
      </div>

      {/* Transparency banner */}
      <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] px-4 py-3 flex items-start gap-2.5 text-xs text-sky-200/90">
        <ShieldAlert className="h-4 w-4 shrink-0 text-sky-400 mt-0.5" aria-hidden="true" />
        <p>
          Public Data Notice: All orbital entries come exclusively from open civil catalogs (WhereTheISS, CelesTrak GP JSON, and Launch Library 2). ATLAS PRIME does not access or claim access to classified imagery or defense tracking networks.
        </p>
      </div>

      {/* ISS Live Map & Telemetry */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-white">Live ISS Ground Position</h2>
            <ProvenanceBadge status={data?.iss.meta.status ?? "SAMPLE"} source="WhereTheISS" />
          </div>
          <WorldMap
            center={iss ? [iss.longitude, iss.latitude] : [0, 20]}
            zoom={2.0}
            height="340px"
            showOrbitTrack={track}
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
            <p className="text-xs text-slate-400">Derived Keplerian altitude & period from CelesTrak GP JSON elements</p>
          </div>
          <ProvenanceBadge status={data?.catalog.meta.status ?? "SAMPLE"} source="CelesTrak GP" />
        </div>

        <div className="flex flex-col sm:flex-row gap-3 justify-between">
          <div className="flex flex-wrap gap-1.5">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroup(g.id)}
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
          <div className="relative max-w-xs w-full">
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

        {filteredCatalog.length > 0 ? (
          <div className="atlas-table-wrapper max-h-[380px]" tabIndex={0} role="region" aria-label="Satellite catalog table">
            <table className="atlas-table w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] font-mono uppercase tracking-wider text-slate-400">
                  <th scope="col" className="px-3 py-2.5">Object</th>
                  <th scope="col" className="px-3 py-2.5">NORAD ID</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Est. Altitude</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Inclination</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Period</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Epoch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono">
                {filteredCatalog.map((s) => (
                  <tr key={s.noradId} className="hover:bg-cyan-400/[0.04]">
                    <th scope="row" className="px-3 py-2.5 font-sans font-medium text-white">{s.name}</th>
                    <td className="px-3 py-2.5 text-cyan-300">{s.noradId}</td>
                    <td className="px-3 py-2.5 text-right text-slate-200">{s.approxAltitudeKm.toLocaleString()} km</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{s.inclinationDeg}°</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{s.periodMinutes} min</td>
                    <td className="px-3 py-2.5 text-right text-slate-500">{s.epoch.slice(0, 10)}</td>
                  </tr>
                ))}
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
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Rocket className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            Upcoming Space Missions
          </h2>
          <ProvenanceBadge status={data?.launches.meta.status ?? "SAMPLE"} source="Launch Library 2" />
        </div>
        {launches.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {launches.map((l) => (
              <div key={l.id} className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                    <span className="text-cyan-300">{l.status}</span>
                    <span className="text-slate-400">{l.net ? formatRelativeTime(l.net) : "TBD"}</span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-white">{l.name}</h3>
                  <p className="mt-1 text-xs text-sky-300/80">{l.provider} · {l.rocket}</p>
                  <p className="mt-2 text-xs text-slate-400 line-clamp-3">{l.missionDescription}</p>
                </div>
                <p className="text-[11px] font-mono text-slate-500 border-t border-white/[0.06] pt-2.5">
                  {l.locationName}
                </p>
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
