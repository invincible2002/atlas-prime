"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpDown, Search, ArrowRight, Globe2 } from "lucide-react";
import { WorldMap } from "@/components/maps/WorldMap";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatCompactNumber, formatNumber } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, CountrySummary } from "@/types";

const REGIONS = ["All", "Africa", "Americas", "Asia", "Europe", "Oceania", "Antarctic"];

export default function CountriesPage() {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("All");
  const [sortKey, setSortKey] = useState<"population" | "area" | "name">("population");
  const [sortDesc, setSortDesc] = useState(true);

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
      else diff = a[sortKey] - b[sortKey];
      return sortDesc ? -diff : diff;
    });
  }, [env?.data, region, search, sortKey, sortDesc]);

  const mapMarkers = useMemo(
    () =>
      filtered.slice(0, 65).map((c) => ({
        id: c.cca3,
        lat: c.latlng[0],
        lng: c.latlng[1],
        label: c.name,
        sublabel: `${c.capital} · Pop ${formatCompactNumber(c.population)}`,
        color: "#22d3ee",
      })),
    [filtered]
  );

  const toggleSort = (key: "population" | "area" | "name") => {
    if (sortKey === key) setSortDesc((v) => !v);
    else {
      setSortKey(key);
      setSortDesc(key !== "name");
    }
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
            Search profiles, flags, capitals, geographic coordinates, and World Bank historical indicators.
          </p>
        </div>
        <ProvenanceBadge status={env?.meta.status ?? "SAMPLE"} source="World Bank & Open Profiles" />
      </div>

      {/* Interactive World Map */}
      <div className="glass-panel rounded-2xl p-4">
        <WorldMap markers={mapMarkers} height="340px" />
        <p className="mt-2 text-[11px] font-mono text-slate-500">
          Showing top {Math.min(65, filtered.length)} filtered country markers · Click a pin or browse the table below
        </p>
      </div>

      {/* Filters */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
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

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by region">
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
                  <th scope="col" className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((c) => (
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
                        </span>
                      </Link>
                    </th>
                    <td className="px-4 py-3 text-slate-300">{c.capital}</td>
                    <td className="px-4 py-3 text-slate-400">{c.region}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-200">{formatNumber(c.population)}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-400">{formatNumber(Math.round(c.area))}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/countries/${c.cca3}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                      >
                        Inspect <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
