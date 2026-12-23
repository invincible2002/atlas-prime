"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download } from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { csvEscape, formatCompactNumber, formatCurrencyCompact, formatNumber } from "@/lib/utilities/format";
import type { ApiEnvelope, CountryIndicators, CountrySummary } from "@/types";

const COMPARE_PRESETS = ["USA", "CHN", "IND", "DEU", "JPN", "BRA"];
const METRICS = [
  { id: "gdpUsd", label: "GDP (USD)", fmt: formatCurrencyCompact },
  { id: "gdpPerCapita", label: "GDP / Capita (USD)", fmt: formatCurrencyCompact },
  { id: "populationHistory", label: "Population", fmt: (v: number | null) => formatCompactNumber(v, 2) },
  { id: "internetUsersPct", label: "Internet Users (%)", fmt: (v: number | null) => (v !== null ? `${v.toFixed(1)}%` : "N/A") },
  { id: "lifeExpectancy", label: "Life Expectancy (yrs)", fmt: (v: number | null) => (v !== null ? `${v.toFixed(1)}` : "N/A") },
] as const;

type MetricId = (typeof METRICS)[number]["id"];

export default function AnalyticsPage() {
  const [selectedCodes, setSelectedCodes] = useState<string[]>(["USA", "IND", "DEU"]);
  const [metric, setMetric] = useState<MetricId>("gdpUsd");
  const [rangeYears, setRangeYears] = useState<number>(15);

  const { data: countriesEnv } = useQuery<ApiEnvelope<CountrySummary[]>>({
    queryKey: ["countries-all"],
    queryFn: async () => (await fetch("/api/countries")).json(),
    staleTime: 10 * 60_000,
  });

  const { data: comparisonData, isLoading } = useQuery<
    Array<{ code: string; indicators: CountryIndicators }>
  >({
    queryKey: ["analytics-compare", selectedCodes.join(",")],
    queryFn: async () => {
      const results = await Promise.all(
        selectedCodes.map(async (code) => {
          const r = await fetch(`/api/countries/${code}`);
          const json = await r.json();
          return { code, indicators: json?.data?.indicators as CountryIndicators };
        })
      );
      return results.filter((x) => Boolean(x.indicators));
    },
    enabled: selectedCodes.length > 0,
    staleTime: 15 * 60_000,
  });

  const toggleCode = (code: string) => {
    setSelectedCodes((prev) => {
      if (prev.includes(code)) return prev.length > 1 ? prev.filter((x) => x !== code) : prev;
      if (prev.length >= 4) return [...prev.slice(1), code];
      return [...prev, code];
    });
  };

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

  const colors = ["#22d3ee", "#2d7eff", "#10b981", "#f59e0b"];
  const activeMetric = METRICS.find((m) => m.id === metric) ?? METRICS[0];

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
    a.download = `atlas-prime-${metric}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ metric, rangeYears, data: chartData }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `atlas-prime-${metric}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const topByPop = (countriesEnv?.data ?? []).slice(0, 10);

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
            Compare official World Bank historical series across nations, inspect rankings, and export CSV/JSON datasets.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
      <div className="glass-panel rounded-2xl p-5 grid gap-5 lg:grid-cols-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
            Countries (select up to 4)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {COMPARE_PRESETS.map((code) => {
              const active = selectedCodes.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleCode(code)}
                  aria-pressed={active}
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                    active
                      ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
            Indicator
          </p>
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as MetricId)}
            aria-label="Select indicator metric"
            className="w-full rounded-lg border border-white/15 bg-[#050c1a] px-3 py-2 text-xs text-white focus:border-cyan-400"
          >
            {METRICS.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </div>

        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
            Time Horizon
          </p>
          <div className="flex gap-1.5">
            {[5, 10, 15, 20].map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setRangeYears(y)}
                className={`flex-1 rounded-lg border px-2 py-2 font-mono text-xs transition ${
                  rangeYears === y
                    ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                }`}
              >
                {y}Y
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Comparison Chart */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {activeMetric.label} Comparison
            </h2>
            <p className="text-xs text-slate-400">
              Comparing {selectedCodes.join(" · ")} over latest {rangeYears} reported years
            </p>
          </div>
          <ProvenanceBadge status="HISTORICAL" source="World Bank API v2" />
        </div>
        {isLoading ? (
          <div className="h-[320px] flex items-center justify-center text-sm text-slate-400">
            Loading World Bank historical series…
          </div>
        ) : (
          <TelemetryChart
            data={chartData as Array<{ label: string; [key: string]: string | number | null }>}
            type="line"
            height={340}
            series={selectedCodes.map((code, i) => ({
              key: code,
              name: code,
              color: colors[i % colors.length],
            }))}
            yAxisFormatter={(v) => formatCompactNumber(v, 1)}
            tooltipFormatter={(v) => activeMetric.fmt(v)}
          />
        )}
      </div>

      {/* Top 10 Global Population Ranking */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Global Population Rankings (Top 10)</h2>
          <ProvenanceBadge status={countriesEnv?.meta.status ?? "SAMPLE"} source="World Bank & Profiles" />
        </div>
        <div className="atlas-table-wrapper" tabIndex={0} role="region" aria-label="Top 10 population rankings">
          <table className="atlas-table w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] font-mono uppercase tracking-wider text-slate-400">
                <th scope="col" className="px-3 py-2.5">#</th>
                <th scope="col" className="px-3 py-2.5">Country</th>
                <th scope="col" className="px-3 py-2.5">Region</th>
                <th scope="col" className="px-3 py-2.5 text-right">Population</th>
                <th scope="col" className="px-3 py-2.5 text-right">Area (km²)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {topByPop.map((c, idx) => (
                <tr key={c.cca3} className="hover:bg-cyan-400/[0.04]">
                  <td className="px-3 py-2.5 font-mono text-cyan-400">{idx + 1}</td>
                  <th scope="row" className="px-3 py-2.5 font-medium text-white">{c.name}</th>
                  <td className="px-3 py-2.5 text-slate-400">{c.region}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(c.population)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-400">{formatNumber(Math.round(c.area))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
