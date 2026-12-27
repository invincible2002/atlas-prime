"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Bookmark,
  Download,
  Globe2,
  MapPin,
  Search,
  ShieldCheck,
} from "lucide-react";
import { WorldMap, type ChoroplethConfig, type ChoroplethEntry } from "@/components/maps/WorldMap";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { csvEscape, formatCompactNumber, formatNumber } from "@/lib/utilities/format";
import { fetchSyncedCountries, getLocalSavedCountries } from "@/lib/supabase/sync";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, CountrySummary } from "@/types";

const REGIONS = ["All", "Africa", "Americas", "Asia", "Europe", "Oceania", "Antarctic"];

type SortKey = "population" | "area" | "density" | "name";
type MapMode = "pins" | "population" | "density" | "area" | "region";

const MAP_MODES: Array<{ id: MapMode; label: string }> = [
  { id: "population", label: "Population" },
  { id: "density", label: "Density" },
  { id: "area", label: "Area" },
  { id: "region", label: "Region" },
  { id: "pins", label: "Pins" },
];

const REGION_COLORS: Record<string, string> = {
  Africa: "#f59e0b",
  Americas: "#3b82f6",
  Asia: "#06b6d4",
  Europe: "#10b981",
  Oceania: "#a855f7",
  Antarctic: "#94a3b8",
};

const CHOROPLETH_LEGENDS: Record<Exclude<MapMode, "pins">, Array<{ color: string; label: string }>> = {
  population: [
    { color: "#0f2a47", label: "< 1M" },
    { color: "#124b73", label: "1M–10M" },
    { color: "#0e7490", label: "10M–50M" },
    { color: "#06b6d4", label: "50M–150M" },
    { color: "#38bdf8", label: "150M–500M" },
    { color: "#a5f3fc", label: "500M+" },
  ],
  density: [
    { color: "#0f293a", label: "< 15/km²" },
    { color: "#134e4a", label: "15–50" },
    { color: "#0d9488", label: "50–150" },
    { color: "#f59e0b", label: "150–400" },
    { color: "#f97316", label: "400–1k" },
    { color: "#f43f5e", label: "1k+" },
  ],
  area: [
    { color: "#1e1b4b", label: "< 25k km²" },
    { color: "#312e81", label: "25k–150k" },
    { color: "#4338ca", label: "150k–500k" },
    { color: "#6366f1", label: "500k–2M" },
    { color: "#818cf8", label: "2M–7M" },
    { color: "#c7d2fe", label: "7M+" },
  ],
  region: Object.entries(REGION_COLORS).map(([label, color]) => ({ color, label })),
};

function getDensity(c: CountrySummary): number {
  return c.area > 0 ? c.population / c.area : 0;
}

function getPopulationColor(pop: number): string {
  if (pop >= 500_000_000) return "#a5f3fc";
  if (pop >= 150_000_000) return "#38bdf8";
  if (pop >= 50_000_000) return "#06b6d4";
  if (pop >= 10_000_000) return "#0e7490";
  if (pop >= 1_000_000) return "#124b73";
  return "#0f2a47";
}

function getDensityColor(density: number): string {
  if (density >= 1000) return "#f43f5e";
  if (density >= 400) return "#f97316";
  if (density >= 150) return "#f59e0b";
  if (density >= 50) return "#0d9488";
  if (density >= 15) return "#134e4a";
  return "#0f293a";
}

function getAreaColor(area: number): string {
  if (area >= 7_000_000) return "#c7d2fe";
  if (area >= 2_000_000) return "#818cf8";
  if (area >= 500_000) return "#6366f1";
  if (area >= 150_000) return "#4338ca";
  if (area >= 25_000) return "#312e81";
  return "#1e1b4b";
}

export default function CountriesPage() {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("All");
  const [unOnly, setUnOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [savedCodes, setSavedCodes] = useState<string[]>(() => getLocalSavedCountries());
  const [sortKey, setSortKey] = useState<SortKey>("population");
  const [sortDesc, setSortDesc] = useState(true);
  const [mapMode, setMapMode] = useState<MapMode>("population");
  const [focusedCountry, setFocusedCountry] = useState<CountrySummary | null>(null);

  useEffect(() => {
    let active = true;
    fetchSyncedCountries().then((res) => {
      if (active && res.synced) setSavedCodes(res.codes);
    });
    return () => {
      active = false;
    };
  }, []);

  const { data: env, isLoading, isError } = useQuery<ApiEnvelope<CountrySummary[]>>({
    queryKey: ["countries-all"],
    queryFn: async () => (await fetch("/api/countries")).json(),
    staleTime: 10 * 60_000,
  });

  const filtered = useMemo(() => {
    let list = env?.data ?? [];
    if (region !== "All") {
      list = list.filter((c) => c.region === region);
    }
    if (unOnly) {
      list = list.filter((c) => c.unMember);
    }
    if (savedOnly) {
      list = list.filter((c) => savedCodes.includes(c.cca3));
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.capital.toLowerCase().includes(q) ||
          c.cca2.toLowerCase().includes(q) ||
          c.cca3.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      let diff = 0;
      if (sortKey === "name") diff = a.name.localeCompare(b.name);
      else if (sortKey === "density") diff = getDensity(a) - getDensity(b);
      else diff = a[sortKey] - b[sortKey];
      return sortDesc ? -diff : diff;
    });
  }, [env?.data, region, unOnly, savedOnly, savedCodes, search, sortKey, sortDesc]);

  const summary = useMemo(() => {
    const totalPop = filtered.reduce((acc, c) => acc + (c.population || 0), 0);
    const totalArea = filtered.reduce((acc, c) => acc + (c.area || 0), 0);
    const unCount = filtered.filter((c) => c.unMember).length;
    return { count: filtered.length, totalPop, totalArea, unCount };
  }, [filtered]);

  const mapMarkers = useMemo(
    () =>
      mapMode === "pins"
        ? filtered.slice(0, 65).map((c) => ({
            id: c.cca3,
            lat: c.latlng[0],
            lng: c.latlng[1],
            label: c.name,
            sublabel: `${c.capital} · Pop ${formatCompactNumber(c.population)}`,
            color: savedCodes.includes(c.cca3) ? "#f59e0b" : "#22d3ee",
          }))
        : [],
    [filtered, savedCodes, mapMode]
  );

  const choropleth = useMemo<ChoroplethConfig>(() => {
    if (mapMode === "pins") {
      return { mode: "none", valuesByCcn3: {} };
    }
    const valuesByCcn3: Record<string, ChoroplethEntry> = {};
    for (const c of filtered) {
      if (!c.ccn3) continue;
      const key = c.ccn3.padStart(3, "0");
      if (mapMode === "population") {
        valuesByCcn3[key] = {
          color: getPopulationColor(c.population),
          valueLabel: `Pop: ${formatCompactNumber(c.population, 2)}`,
          name: c.name,
          cca3: c.cca3,
        };
      } else if (mapMode === "density") {
        const d = getDensity(c);
        valuesByCcn3[key] = {
          color: getDensityColor(d),
          valueLabel: `Density: ${d.toFixed(1)}/km²`,
          name: c.name,
          cca3: c.cca3,
        };
      } else if (mapMode === "area") {
        valuesByCcn3[key] = {
          color: getAreaColor(c.area),
          valueLabel: `Area: ${formatCompactNumber(c.area, 2)} km²`,
          name: c.name,
          cca3: c.cca3,
        };
      } else {
        valuesByCcn3[key] = {
          color: REGION_COLORS[c.region] ?? "#64748b",
          valueLabel: `${c.region}${c.subregion ? ` · ${c.subregion}` : ""}`,
          name: c.name,
          cca3: c.cca3,
        };
      }
    }
    return { mode: mapMode, valuesByCcn3 };
  }, [filtered, mapMode]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc((v) => !v);
    else {
      setSortKey(key);
      setSortDesc(key !== "name");
    }
  };

  const exportCsv = () => {
    const headers = ["ISO3", "ISO2", "Name", "Capital", "Region", "Population", "AreaKm2", "DensityPerKm2", "UNMember"];
    const lines = [headers.join(",")];
    for (const c of filtered) {
      lines.push(
        [
          csvEscape(c.cca3),
          csvEscape(c.cca2),
          csvEscape(c.name),
          csvEscape(c.capital),
          csvEscape(c.region),
          csvEscape(c.population),
          csvEscape(Math.round(c.area)),
          csvEscape(getDensity(c).toFixed(2)),
          csvEscape(c.unMember ? "Yes" : "No"),
        ].join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `atlas-prime-countries-${region.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Country Intelligence
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Globe2 className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Explore Nations
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Search profiles, flags, capitals, geographic coordinates, population density, and World Bank historical indicators.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:border-cyan-400/40 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <ProvenanceBadge status={env?.meta.status ?? "SAMPLE"} source="World Bank & Open Profiles" />
        </div>
      </div>

      {/* Regional KPI Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Filtered Scope</p>
          <p className="mt-1 text-2xl font-mono font-bold text-white">{summary.count}</p>
          <p className="text-[11px] text-slate-500">{region === "All" ? "Worldwide entries" : `${region} region`}</p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Combined Population</p>
          <p className="mt-1 text-2xl font-mono font-bold text-cyan-300">{formatCompactNumber(summary.totalPop, 2)}</p>
          <p className="text-[11px] text-slate-500">World Bank official series</p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Combined Land Area</p>
          <p className="mt-1 text-2xl font-mono font-bold text-white">{formatCompactNumber(summary.totalArea, 2)} km²</p>
          <p className="text-[11px] text-slate-500">Aggregated territory area</p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">UN Member States</p>
          <p className="mt-1 text-2xl font-mono font-bold text-emerald-300">{summary.unCount}</p>
          <p className="text-[11px] text-slate-500">Saved watchlist: {savedCodes.length}</p>
        </div>
      </div>

      {/* Interactive World Choropleth / Pin Map */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Map color mode"
          >
            {MAP_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMapMode(m.id)}
                aria-pressed={mapMode === m.id}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider transition",
                  mapMode === m.id
                    ? "border-cyan-400/60 bg-cyan-400/18 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {mapMode !== "pins" && (
            <div
              className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-300"
              aria-label={`${mapMode} legend`}
            >
              {CHOROPLETH_LEGENDS[mapMode].map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1">
                  <span
                    className="h-2.5 w-3.5 rounded-[2px] border border-white/15"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <WorldMap
          markers={mapMarkers}
          choropleth={choropleth}
          height="350px"
          onSelectMarker={(m) => {
            const hit = filtered.find((c) => c.cca3 === m.id) ?? null;
            setFocusedCountry(hit);
          }}
          onSelectCountry={(cca3) => {
            const hit = filtered.find((c) => c.cca3 === cca3) ?? env?.data.find((c) => c.cca3 === cca3) ?? null;
            setFocusedCountry(hit);
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-slate-500">
            {mapMode === "pins"
              ? `Showing top ${Math.min(65, filtered.length)} filtered country markers (amber = saved) · Click a pin to inspect`
              : `World choropleth shaded by ${mapMode} (${Object.keys(choropleth.valuesByCcn3).length} matched polygons) · Hover or click any nation`}
          </span>
          {focusedCountry && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 text-cyan-100">
              <span>
                {focusedCountry.name} ({focusedCountry.capital}) · Pop {formatCompactNumber(focusedCountry.population)} ·{" "}
                {getDensity(focusedCountry).toFixed(1)}/km²
              </span>
              <Link
                href={`/countries/${focusedCountry.cca3}`}
                className="font-semibold text-cyan-300 hover:underline inline-flex items-center gap-1"
              >
                Open Profile <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" aria-hidden="true" />
            <label htmlFor="country-search" className="visually-hidden">Search countries</label>
            <input
              id="country-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by country name, capital, or ISO code…"
              className="w-full rounded-xl border border-white/12 bg-black/40 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUnOnly((v) => !v)}
              aria-pressed={unOnly}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                unOnly
                  ? "border-emerald-400/55 bg-emerald-500/15 text-emerald-200"
                  : "border-white/12 bg-white/[0.03] text-slate-300 hover:text-white"
              )}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              UN Members Only
            </button>
            <button
              type="button"
              onClick={() => setSavedOnly((v) => !v)}
              aria-pressed={savedOnly}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                savedOnly
                  ? "border-amber-400/55 bg-amber-500/15 text-amber-200"
                  : "border-white/12 bg-white/[0.03] text-slate-300 hover:text-white"
              )}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              Saved Only ({savedCodes.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3" role="group" aria-label="Filter by region">
          {REGIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRegion(r)}
              aria-pressed={region === r}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                region === r
                  ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              )}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Accessible Responsive Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading country directory…</div>
        ) : isError || (env && env.data.length === 0) ? (
          <div role="alert" className="p-10 text-center text-sm text-rose-300">
            Country dataset is temporarily unavailable ({env?.meta.note ?? "network error"}).
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No nations match the selected filters. Try clearing search or toggling off Saved Only.
          </div>
        ) : (
          <div tabIndex={0} role="region" aria-label="Countries data table" className="atlas-table-wrapper max-h-[600px]">
            <table className="atlas-table w-full text-left text-sm">
              <caption className="visually-hidden">
                Filtered directory of {filtered.length} countries and territories
              </caption>
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] font-mono uppercase tracking-[0.14em] text-slate-400">
                  <th scope="col" className="px-4 py-3">
                    <button type="button" onClick={() => toggleSort("name")} className="inline-flex items-center gap-1 hover:text-white">
                      Country <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3">Capital</th>
                  <th scope="col" className="px-4 py-3">Region</th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort("population")} className="inline-flex items-center gap-1 hover:text-white ml-auto">
                      Population <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort("area")} className="inline-flex items-center gap-1 hover:text-white ml-auto">
                      Area (km²) <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <button type="button" onClick={() => toggleSort("density")} className="inline-flex items-center gap-1 hover:text-white ml-auto">
                      Density <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((c) => {
                  const density = getDensity(c);
                  const isSaved = savedCodes.includes(c.cca3);
                  return (
                    <tr key={c.cca3} className="hover:bg-cyan-400/[0.04] transition-colors">
                      <th scope="row" className="px-4 py-3 font-medium text-white">
                        <Link href={`/countries/${c.cca3}`} className="inline-flex items-center gap-3 hover:text-cyan-300">
                          <Image
                            src={c.flagPng}
                            alt={`Flag of ${c.name}`}
                            width={28}
                            height={20}
                            className="h-5 w-7 rounded-[3px] object-cover border border-white/10 shrink-0"
                          />
                          <span>
                            {c.name}
                            <span className="ml-2 font-mono text-[10px] text-slate-500">{c.cca3}</span>
                            {isSaved && (
                              <Bookmark className="ml-1.5 inline h-3 w-3 fill-amber-300 text-amber-300" aria-label="Saved" />
                            )}
                          </span>
                        </Link>
                      </th>
                      <td className="px-4 py-3 text-slate-300">{c.capital}</td>
                      <td className="px-4 py-3 text-slate-400">{c.region}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200">{formatNumber(c.population)}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-400">{formatNumber(Math.round(c.area))}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">
                        {density > 0 ? `${density.toFixed(1)}/km²` : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2.5 text-xs">
                          <Link
                            href={`/globe?lat=${c.latlng[0]}&lng=${c.latlng[1]}&name=${encodeURIComponent(c.name)}`}
                            title={`Fly to ${c.name} on 3D Globe`}
                            className="text-slate-400 hover:text-cyan-300"
                          >
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                          <Link
                            href={`/analytics?codes=${c.cca3},USA,IND`}
                            title={`Compare ${c.name} in Analytics Center`}
                            className="text-slate-400 hover:text-sky-300"
                          >
                            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                          <Link
                            href={`/countries/${c.cca3}`}
                            className="inline-flex items-center gap-1 font-medium text-cyan-300 hover:text-cyan-200"
                          >
                            Inspect <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
