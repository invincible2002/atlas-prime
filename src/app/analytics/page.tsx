"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Check,
  Download,
  LineChart as LineChartIcon,
  Plus,
  Search,
  Share2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { csvEscape, formatCompactNumber, formatCurrencyCompact, formatNumber } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, CountryIndicators, CountrySummary } from "@/types";

const COMPARE_PRESETS = ["USA", "CHN", "IND", "DEU", "JPN", "BRA"];
const REGIONS = ["All", "Asia", "Europe", "Americas", "Africa", "Oceania"] as const;
const SERIES_COLORS = ["#22d3ee", "#2d7eff", "#10b981", "#f59e0b"];

const METRICS = [
  { id: "gdpUsd", label: "GDP (USD)", kind: "pct", fmt: formatCurrencyCompact },
  { id: "gdpPerCapita", label: "GDP / Capita (USD)", kind: "pct", fmt: formatCurrencyCompact },
  {
    id: "populationHistory",
    label: "Population",
    kind: "pct",
    fmt: (v: number | null) => formatCompactNumber(v, 2),
  },
  {
    id: "co2PerCapita",
    label: "CO₂ / Capita (t)",
    kind: "pct",
    fmt: (v: number | null) => (v !== null ? `${v.toFixed(2)} t` : "N/A"),
  },
  {
    id: "internetUsersPct",
    label: "Internet Users (%)",
    kind: "pp",
    fmt: (v: number | null) => (v !== null ? `${v.toFixed(1)}%` : "N/A"),
  },
  {
    id: "lifeExpectancy",
    label: "Life Expectancy (yrs)",
    kind: "abs",
    fmt: (v: number | null) => (v !== null ? `${v.toFixed(1)} yrs` : "N/A"),
  },
] as const;

type MetricId = (typeof METRICS)[number]["id"];
type ChartType = "line" | "area" | "bar";
type RankSort = "population" | "area" | "density";

function isMetricId(val: string | null): val is MetricId {
  return METRICS.some((m) => m.id === val);
}

function isChartType(val: string | null): val is ChartType {
  return val === "line" || val === "area" || val === "bar";
}

function parseCodesParam(raw: string | null): string[] {
  if (!raw) return ["USA", "IND", "DEU"];
  const list = Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Z]{3}$/.test(s))
    )
  ).slice(0, 4);
  return list.length > 0 ? list : ["USA", "IND", "DEU"];
}

function buildAnalyticsQuery(codes: string[], metric: MetricId, rangeYears: number, chartType: ChartType): string {
  const p = new URLSearchParams();
  p.set("codes", codes.join(","));
  p.set("metric", metric);
  p.set("range", String(rangeYears));
  p.set("chart", chartType);
  return `?${p.toString()}`;
}

function AnalyticsContent() {
  const sp = useSearchParams();
  const router = useRouter();

  const [selectedCodes, setSelectedCodes] = useState<string[]>(() => parseCodesParam(sp.get("codes")));
  const [metric, setMetric] = useState<MetricId>(() => {
    const m = sp.get("metric");
    return isMetricId(m) ? m : "gdpUsd";
  });
  const [rangeYears, setRangeYears] = useState<number>(() => {
    const n = Number(sp.get("range"));
    return [5, 10, 15, 20].includes(n) ? n : 15;
  });
  const [chartType, setChartType] = useState<ChartType>(() => {
    const c = sp.get("chart");
    return isChartType(c) ? c : "line";
  });
  const [countrySearch, setCountrySearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rankRegion, setRankRegion] = useState<string>("All");
  const [rankSort, setRankSort] = useState<RankSort>("population");
  const [rankLimit, setRankLimit] = useState<10 | 25>(10);

  const syncState = (nextCodes: string[], nextMetric: MetricId, nextRange: number, nextChart: ChartType) => {
    setSelectedCodes(nextCodes);
    setMetric(nextMetric);
    setRangeYears(nextRange);
    setChartType(nextChart);
    router.replace(`/analytics${buildAnalyticsQuery(nextCodes, nextMetric, nextRange, nextChart)}`, {
      scroll: false,
    });
  };

  const { data: countriesEnv } = useQuery<ApiEnvelope<CountrySummary[]>>({
    queryKey: ["countries-all"],
    queryFn: async () => (await fetch("/api/countries")).json(),
    staleTime: 10 * 60_000,
  });

  const allCountries = useMemo(() => countriesEnv?.data ?? [], [countriesEnv]);
  const countryMap = useMemo(() => {
    const m = new Map<string, CountrySummary>();
    for (const c of allCountries) m.set(c.cca3, c);
    return m;
  }, [allCountries]);

  const { data: comparisonData, isLoading } = useQuery<
    Array<{ code: string; indicators: CountryIndicators }>
  >({
    queryKey: ["analytics-compare", selectedCodes.join(",")],
    queryFn: async () => {
      const results = await Promise.all(
        selectedCodes.map(async (code) => {
          const r = await fetch(`/api/countries/${encodeURIComponent(code)}`);
          const json = await r.json();
          return { code, indicators: json?.data?.indicators as CountryIndicators };
        })
      );
      return results.filter((x) => Boolean(x.indicators));
    },
    enabled: selectedCodes.length > 0,
    staleTime: 15 * 60_000,
  });

  const addCode = (code: string) => {
    const norm = code.toUpperCase();
    if (selectedCodes.includes(norm)) return;
    const next = selectedCodes.length >= 4 ? [...selectedCodes.slice(1), norm] : [...selectedCodes, norm];
    syncState(next, metric, rangeYears, chartType);
    setCountrySearch("");
  };

  const removeCode = (code: string) => {
    if (selectedCodes.length <= 1) return;
    syncState(
      selectedCodes.filter((c) => c !== code),
      metric,
      rangeYears,
      chartType
    );
  };

  const toggleCode = (code: string) => {
    if (selectedCodes.includes(code)) {
      removeCode(code);
    } else {
      addCode(code);
    }
  };

  const searchMatches = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return [];
    return allCountries
      .filter((c) => c.name.toLowerCase().includes(q) || c.cca3.toLowerCase().includes(q))
      .slice(0, 8);
  }, [allCountries, countrySearch]);

  const chartData = useMemo(() => {
    if (!comparisonData) return [];
    const yearsSet = new Set<number>();
    for (const row of comparisonData) {
      for (const pt of row.indicators[metric] ?? []) {
        yearsSet.add(pt.year);
      }
    }
    const years = Array.from(yearsSet).sort((a, b) => a - b).slice(-rangeYears);
    return years.map((yr) => {
      const obj: Record<string, string | number | null> = { label: String(yr) };
      for (const row of comparisonData) {
        const hit = (row.indicators[metric] ?? []).find((p) => p.year === yr);
        obj[row.code] = hit?.value ?? null;
      }
      return obj;
    });
  }, [comparisonData, metric, rangeYears]);

  const activeMetric = METRICS.find((m) => m.id === metric) ?? METRICS[0];

  const kpiCards = useMemo(() => {
    return selectedCodes.map((code, idx) => {
      const row = comparisonData?.find((r) => r.code === code);
      const pts = (row?.indicators[metric] ?? [])
        .filter((p) => p.value !== null)
        .sort((a, b) => a.year - b.year)
        .slice(-rangeYears);
      const latest = pts.at(-1) ?? null;
      const first = pts[0] ?? null;

      let deltaText: string | null = null;
      let positive: boolean | null = null;
      if (latest && first && latest.year !== first.year && latest.value !== null && first.value !== null) {
        const diff = latest.value - first.value;
        positive = diff >= 0;
        if (activeMetric.kind === "pct" && first.value !== 0) {
          const pct = (diff / Math.abs(first.value)) * 100;
          deltaText = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}% vs ${first.year}`;
        } else if (activeMetric.kind === "pp") {
          deltaText = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)} pp vs ${first.year}`;
        } else {
          deltaText = `${diff >= 0 ? "+" : ""}${diff.toFixed(1)} vs ${first.year}`;
        }
      }

      return {
        code,
        name: countryMap.get(code)?.name ?? code,
        flagSvg: countryMap.get(code)?.flagSvg,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        latestValue: latest?.value ?? null,
        latestYear: latest?.year ?? null,
        deltaText,
        positive,
      };
    });
  }, [selectedCodes, comparisonData, metric, rangeYears, activeMetric.kind, countryMap]);

  const exportCsv = () => {
    const headers = ["Year", ...selectedCodes];
    const lines = [headers.join(",")];
    for (const row of chartData) {
      lines.push([csvEscape(row.label), ...selectedCodes.map((c) => csvEscape(row[c]))].join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `atlas-prime-${metric}-${selectedCodes.join("-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    const blob = new Blob(
      [JSON.stringify({ metric, rangeYears, codes: selectedCodes, data: chartData }, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `atlas-prime-${metric}-${selectedCodes.join("-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyShareUrl = async () => {
    try {
      const url = `${window.location.origin}/analytics${buildAnalyticsQuery(selectedCodes, metric, rangeYears, chartType)}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const rankedCountries = useMemo(() => {
    const filtered =
      rankRegion === "All" ? allCountries : allCountries.filter((c) => c.region === rankRegion);
    const sorted = [...filtered].sort((a, b) => {
      if (rankSort === "area") return (b.area || 0) - (a.area || 0);
      if (rankSort === "density") {
        const da = a.area > 0 ? a.population / a.area : 0;
        const db = b.area > 0 ? b.population / b.area : 0;
        return db - da;
      }
      return (b.population || 0) - (a.population || 0);
    });
    return sorted.slice(0, rankLimit);
  }, [allCountries, rankRegion, rankSort, rankLimit]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Analytical Workbench
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <BarChart3 className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Analytics Center
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Compare any 4 nations using official World Bank historical series, inspect regional rankings, and share or export datasets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyShareUrl}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 transition"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Link Copied" : "Share Link"}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> CSV
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> JSON
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Any-Country Search */}
          <div className="lg:col-span-5 relative">
            <label htmlFor="analytics-country-search" className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Add Any Country (up to 4)
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <input
                id="analytics-country-search"
                type="search"
                value={countrySearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search any country name or ISO code (e.g. FRA, SGP)…"
                className="w-full rounded-lg border border-white/15 bg-[#050c1a] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400"
              />
            </div>
            {searchFocused && searchMatches.length > 0 && (
              <ul
                role="listbox"
                aria-label="Matching countries"
                className="absolute left-0 right-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-cyan-400/30 bg-[#050c1a]/98 p-1 shadow-2xl backdrop-blur-xl"
              >
                {searchMatches.map((c) => {
                  const active = selectedCodes.includes(c.cca3);
                  return (
                    <li key={c.cca3}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          addCode(c.cca3);
                        }}
                        disabled={active}
                        className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-cyan-400/12 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2 text-white min-w-0">
                          <Image src={c.flagSvg} alt="" width={20} height={14} className="h-3.5 w-5 rounded-[2px] object-cover shrink-0" />
                          <span className="truncate">{c.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">{c.cca3}</span>
                        </span>
                        <span className="font-mono text-[10px] text-cyan-300">{active ? "Added" : "+ Add"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="analytics-metric" className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Indicator
            </label>
            <select
              id="analytics-metric"
              value={metric}
              onChange={(e) => syncState(selectedCodes, e.target.value as MetricId, rangeYears, chartType)}
              className="w-full rounded-lg border border-white/15 bg-[#050c1a] px-3 py-2 text-xs text-white focus:border-cyan-400"
            >
              {METRICS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Time Horizon
            </p>
            <div className="flex gap-1">
              {[5, 10, 15, 20].map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => syncState(selectedCodes, metric, y, chartType)}
                  aria-pressed={rangeYears === y}
                  className={cn(
                    "flex-1 rounded-lg border px-1.5 py-2 font-mono text-xs transition",
                    rangeYears === y
                      ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {y}Y
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Chart Type
            </p>
            <div className="flex gap-1">
              {(
                [
                  { id: "line", label: "Line", Icon: LineChartIcon },
                  { id: "area", label: "Area", Icon: Activity },
                  { id: "bar", label: "Bar", Icon: BarChart3 },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => syncState(selectedCodes, metric, rangeYears, id)}
                  aria-pressed={chartType === id}
                  title={`${label} chart`}
                  className={cn(
                    "flex-1 inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-[11px] transition",
                    chartType === id
                      ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden xl:inline">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active Chips & Quick Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Active:</span>
            {selectedCodes.map((code, idx) => (
              <span
                key={code}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-white"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                  aria-hidden="true"
                />
                {countryMap.get(code)?.name ?? code} ({code})
                {selectedCodes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeCode(code)}
                    aria-label={`Remove ${code}`}
                    className="ml-0.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Presets:</span>
            {COMPARE_PRESETS.map((code) => {
              const active = selectedCodes.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleCode(code)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-[11px] transition",
                    active
                      ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {code}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Latest Value & Delta Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((k) => (
          <Link
            key={k.code}
            href={`/countries/${k.code}`}
            className="glass-panel glass-panel-hover rounded-2xl p-4 flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: k.color }} />
                {k.flagSvg && (
                  <Image src={k.flagSvg} alt="" width={20} height={14} className="h-3.5 w-5 rounded-[2px] object-cover shrink-0" />
                )}
                <span className="text-xs font-medium text-white truncate">{k.name}</span>
              </div>
              <span className="font-mono text-[10px] text-slate-400">{k.latestYear ?? "—"}</span>
            </div>
            <p className="text-2xl font-mono font-bold text-white">
              {isLoading ? "…" : activeMetric.fmt(k.latestValue)}
            </p>
            <div className="flex items-center gap-1 font-mono text-[11px]">
              {k.deltaText ? (
                <>
                  {k.positive ? (
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  )}
                  <span className={k.positive ? "text-emerald-300" : "text-amber-300"}>{k.deltaText}</span>
                </>
              ) : (
                <span className="text-slate-500">No multi-year delta</span>
              )}
            </div>
          </Link>
        ))}
      </div>

      {/* Main Comparison Chart */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {activeMetric.label} Comparison
            </h2>
            <p className="text-xs text-slate-400">
              Comparing {selectedCodes.join(" · ")} over latest {rangeYears} reported years ({chartType} view)
            </p>
          </div>
          <ProvenanceBadge status="HISTORICAL" source="World Bank API v2" />
        </div>
        {isLoading ? (
          <div className="h-[340px] flex items-center justify-center text-sm text-slate-400">
            Loading World Bank historical series…
          </div>
        ) : (
          <TelemetryChart
            data={chartData as Array<{ label: string; [key: string]: string | number | null }>}
            type={chartType}
            height={340}
            series={selectedCodes.map((code, i) => ({
              key: code,
              name: countryMap.get(code)?.name ?? code,
              color: SERIES_COLORS[i % SERIES_COLORS.length],
            }))}
            yAxisFormatter={(v) => formatCompactNumber(v, 1)}
            tooltipFormatter={(v) => activeMetric.fmt(v)}
          />
        )}
      </div>

      {/* Interactive Global Rankings */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Global Rankings ({rankRegion === "All" ? "Worldwide" : rankRegion} · Top {rankLimit})
            </h2>
            <p className="text-xs text-slate-400">Filter by region, switch sort metric, or click + Compare to plot immediately.</p>
          </div>
          <ProvenanceBadge status={countriesEnv?.meta.status ?? "SAMPLE"} source="World Bank & Profiles" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {REGIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setRankRegion(reg)}
                aria-pressed={rankRegion === reg}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs transition",
                  rankRegion === reg
                    ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                {reg}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            {(["population", "area", "density"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setRankSort(s)}
                aria-pressed={rankSort === s}
                className={cn(
                  "rounded-lg border px-2.5 py-1 capitalize transition",
                  rankSort === s
                    ? "border-blue-400/55 bg-blue-500/15 text-blue-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                {s}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setRankLimit((l) => (l === 10 ? 25 : 10))}
              className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-slate-200 hover:border-cyan-400/40"
            >
              Show {rankLimit === 10 ? "25" : "10"}
            </button>
          </div>
        </div>

        <div className="atlas-table-wrapper max-h-[500px]" tabIndex={0} role="region" aria-label="Global country rankings">
          <table className="atlas-table w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] font-mono uppercase tracking-wider text-slate-400">
                <th scope="col" className="px-3 py-2.5">#</th>
                <th scope="col" className="px-3 py-2.5">Country</th>
                <th scope="col" className="px-3 py-2.5">Region</th>
                <th scope="col" className="px-3 py-2.5 text-right">Population</th>
                <th scope="col" className="px-3 py-2.5 text-right">Area (km²)</th>
                <th scope="col" className="px-3 py-2.5 text-right">Density (/km²)</th>
                <th scope="col" className="px-3 py-2.5 text-right">Chart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rankedCountries.map((c, idx) => {
                const density = c.area > 0 ? c.population / c.area : 0;
                const active = selectedCodes.includes(c.cca3);
                return (
                  <tr key={c.cca3} className="hover:bg-cyan-400/[0.04]">
                    <td className="px-3 py-2.5 font-mono text-cyan-400">{idx + 1}</td>
                    <th scope="row" className="px-3 py-2.5 font-medium text-white">
                      <Link href={`/countries/${c.cca3}`} className="inline-flex items-center gap-2 hover:text-cyan-300">
                        <Image src={c.flagSvg} alt="" width={20} height={14} className="h-3.5 w-5 rounded-[2px] object-cover shrink-0" />
                        <span>{c.name}</span>
                      </Link>
                    </th>
                    <td className="px-3 py-2.5 text-slate-400">{c.region}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(c.population)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-400">{formatNumber(Math.round(c.area))}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {density > 0 ? density.toFixed(1) : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleCode(c.cca3)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition",
                          active
                            ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                            : "border-white/15 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40 hover:text-white"
                        )}
                      >
                        {active ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" /> Added
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" aria-hidden="true" /> Compare
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-12 text-center text-sm font-mono text-slate-400">
          Loading analytics workbench…
        </div>
      }
    >
      <AnalyticsContent />
    </Suspense>
  );
}
