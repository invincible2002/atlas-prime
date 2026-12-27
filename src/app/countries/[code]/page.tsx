"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, Bookmark, BookmarkCheck, Bot, CloudSun, Globe2, MapPin } from "lucide-react";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { AirQualityAlert } from "@/components/ui/AirQualityAlert";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { WorldMap } from "@/components/maps/WorldMap";
import { formatCompactNumber, formatCoords, formatCurrencyCompact, formatNumber } from "@/lib/utilities/format";
import { fetchSyncedCountries, getLocalSavedCountries, toggleSavedCountry } from "@/lib/supabase/sync";
import type { ApiEnvelope, CountryIndicators, CountrySummary, WeatherSnapshot } from "@/types";

interface CountryDetailPayload {
  data: {
    country: CountrySummary;
    indicators: CountryIndicators;
    weather: WeatherSnapshot | null;
  };
  meta: {
    country: ApiEnvelope<unknown>["meta"];
    indicators: ApiEnvelope<unknown>["meta"];
    weather: ApiEnvelope<unknown>["meta"];
  };
}

export default function CountryDetailPage() {
  const params = useParams<{ code: string }>();
  const code = (params?.code ?? "").toUpperCase();
  const [saved, setSaved] = useState<boolean>(() => getLocalSavedCountries().includes(code));

  useEffect(() => {
    let active = true;
    fetchSyncedCountries().then((res) => {
      if (active && res.synced) setSaved(res.codes.includes(code));
    });
    return () => {
      active = false;
    };
  }, [code]);

  const { data, isLoading, isError } = useQuery<CountryDetailPayload>({
    queryKey: ["country-detail", code],
    queryFn: async () => {
      const r = await fetch(`/api/countries/${encodeURIComponent(code)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    enabled: Boolean(code),
  });

  const toggleSave = async () => {
    const nextOptimistic = !saved;
    setSaved(nextOptimistic);
    const result = await toggleSavedCountry(code, data?.data?.country?.name ?? code, saved);
    setSaved(result.saved);
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-16 text-center text-sm text-slate-400">
        Loading intelligence profile for {code}…
      </div>
    );
  }

  if (isError || !data?.data?.country) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-16 text-center space-y-4">
        <p className="text-lg font-semibold text-white">Country profile unavailable ({code})</p>
        <Link href="/countries" className="text-sm text-cyan-300 hover:underline">
          ← Return to Country Explorer
        </Link>
      </div>
    );
  }

  const { country, indicators, weather } = data.data;
  const gdpChart = indicators.gdpUsd.map((p) => ({ label: String(p.year), gdp: p.value }));
  const gdpPcChart = indicators.gdpPerCapita.map((p) => ({ label: String(p.year), gdpPc: p.value }));
  const co2Chart = indicators.co2PerCapita.map((p) => ({ label: String(p.year), co2: p.value }));
  const popChart = indicators.populationHistory.map((p) => ({ label: String(p.year), pop: p.value }));
  const density = country.area > 0 ? country.population / country.area : 0;
  const socialChart = indicators.lifeExpectancy.map((p) => ({
    label: String(p.year),
    life: p.value,
    internet: indicators.internetUsersPct.find((x) => x.year === p.year)?.value ?? null,
  }));

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <Link
        href="/countries"
        className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-slate-400 hover:text-cyan-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Countries
      </Link>

      {/* Hero Header Card */}
      <div className="glass-panel rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <Image
            src={country.flagSvg}
            alt={`Flag of ${country.name}`}
            width={112}
            height={72}
            className="h-18 w-28 rounded-lg object-cover border border-white/15 shrink-0"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-cyan-400">
                {country.region} {country.subregion ? `· ${country.subregion}` : ""}
              </span>
              <ProvenanceBadge status={data.meta.country.status} source="World Bank & Profiles" />
            </div>
            <h1 className="mt-1.5 text-3xl font-bold text-white sm:text-4xl">
              {country.name}
            </h1>
            <p className="text-sm text-slate-400">{country.officialName}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          <Link
            href={`/globe?lat=${country.latlng[0]}&lng=${country.latlng[1]}&name=${encodeURIComponent(country.name)}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-cyan-400/45"
          >
            <Globe2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            3D Globe
          </Link>
          <Link
            href={`/analytics?codes=${country.cca3},USA,IND`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-cyan-400/45"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            Compare
          </Link>
          <Link
            href="/assistant"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-cyan-400/45"
          >
            <Bot className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            AI Analyst
          </Link>
          <button
            type="button"
            onClick={toggleSave}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
          >
            {saved ? <BookmarkCheck className="h-4 w-4" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
            <span>{saved ? "Saved to Watchlist" : "Save Country"}</span>
          </button>
        </div>
      </div>

      {/* Live Capital Air Quality Advisory */}
      <AirQualityAlert
        aqi={weather?.airQuality?.usAqi}
        locationName={`${country.capital !== "N/A" ? country.capital : country.name}`}
        pm25={weather?.airQuality?.pm25}
      />

      {/* Key Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Population", val: formatNumber(country.population), sub: `ISO ${country.cca2} / ${country.cca3}` },
          { label: "Capital", val: country.capital, sub: formatCoords(country.latlng[0], country.latlng[1]) },
          {
            label: "Total Area",
            val: `${formatNumber(Math.round(country.area))} km²`,
            sub: `${density > 0 ? `${density.toFixed(1)} /km² · ` : ""}${country.unMember ? "UN Member" : "Territory / Non-UN"}`,
          },
          {
            label: "Latest GDP",
            val: indicators.gdpUsd.at(-1) ? formatCurrencyCompact(indicators.gdpUsd.at(-1)?.value) : "N/A",
            sub: indicators.gdpUsd.at(-1) ? `World Bank (${indicators.gdpUsd.at(-1)?.year})` : "No series reported",
          },
        ].map((k) => (
          <div key={k.label} className="glass-panel rounded-2xl p-5">
            <p className="text-xs text-slate-400">{k.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono text-white truncate">{k.val}</p>
            <p className="mt-1 text-[11px] font-mono text-slate-500">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* Map + Metadata + Live Weather */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <MapPin className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Geographic Coordinates
            </h2>
            <span className="font-mono text-xs text-slate-400">
              {formatCoords(country.latlng[0], country.latlng[1])}
            </span>
          </div>
          <WorldMap
            center={[country.latlng[1], country.latlng[0]]}
            zoom={3.2}
            height="280px"
            markers={[
              {
                id: country.cca3,
                lat: country.latlng[0],
                lng: country.latlng[1],
                label: country.capital !== "N/A" ? country.capital : country.name,
                sublabel: country.name,
              },
            ]}
          />
        </div>

        <div className="lg:col-span-3 glass-panel rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            Profile Data
          </h2>
          <dl className="space-y-2.5 text-xs">
            <div>
              <dt className="text-slate-500 font-mono uppercase">Languages</dt>
              <dd className="text-slate-200 mt-0.5">{country.languages.join(", ") || "N/A"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 font-mono uppercase">Currencies</dt>
              <dd className="text-slate-200 mt-0.5">
                {country.currencies.map((c) => `${c.code} — ${c.name}${c.symbol ? ` (${c.symbol})` : ""}`).join(", ") || "N/A"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-mono uppercase">Timezones</dt>
              <dd className="text-slate-200 mt-0.5 font-mono">{country.timezones.slice(0, 4).join(", ") || "N/A"}</dd>
            </div>
            <div>
              <dt className="text-slate-500 font-mono uppercase">Borders</dt>
              <dd className="flex flex-wrap gap-1.5 mt-1">
                {country.borders.length > 0 ? (
                  country.borders.map((b) => (
                    <Link
                      key={b}
                      href={`/countries/${b}`}
                      className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-cyan-300 hover:border-cyan-400/40"
                    >
                      {b}
                    </Link>
                  ))
                ) : (
                  <span className="text-slate-400">Island / None</span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-3 glass-panel rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <CloudSun className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                Live Weather
              </h2>
              <ProvenanceBadge status={data.meta.weather.status} />
            </div>
            {weather ? (
              <div className="mt-4 space-y-2">
                <p className="text-4xl font-mono font-bold text-cyan-300">
                  {weather.current.temperatureC.toFixed(1)}°C
                </p>
                <p className="text-sm text-white">{weather.current.condition}</p>
                <div className="grid grid-cols-2 gap-2 pt-2 text-xs font-mono text-slate-300">
                  <div>Humidity: {weather.current.humidityPct}%</div>
                  <div>Wind: {weather.current.windSpeedKmh} km/h</div>
                  <div>Pressure: {Math.round(weather.current.pressureHpa)} hPa</div>
                  <div>AQI: {weather.airQuality?.usAqi ?? "N/A"}</div>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-slate-400">Weather unavailable for these coordinates.</p>
            )}
          </div>
          <Link
            href={`/weather?lat=${country.latlng[0]}&lng=${country.latlng[1]}&name=${encodeURIComponent(country.capital !== "N/A" ? country.capital : country.name)}&country=${encodeURIComponent(country.name)}`}
            className="text-xs font-medium text-cyan-300 hover:underline"
          >
            Open 7-day forecast →
          </Link>
        </div>
      </div>

      {/* World Bank Historical Trends */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">GDP Trend (USD)</h2>
            <ProvenanceBadge status={data.meta.indicators.status} source="World Bank" />
          </div>
          <TelemetryChart
            data={gdpChart}
            series={[{ key: "gdp", name: "GDP (USD)", color: "#22d3ee" }]}
            yAxisFormatter={(v) => formatCompactNumber(v, 1)}
            tooltipFormatter={(v) => formatCurrencyCompact(v)}
          />
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">Population Trajectory</h2>
            <ProvenanceBadge status={data.meta.indicators.status} source="World Bank" />
          </div>
          <TelemetryChart
            data={popChart}
            series={[{ key: "pop", name: "Population", color: "#2d7eff" }]}
            yAxisFormatter={(v) => formatCompactNumber(v, 1)}
            tooltipFormatter={(v) => formatNumber(v)}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">GDP per Capita (USD)</h2>
            <ProvenanceBadge status={data.meta.indicators.status} source="World Bank" />
          </div>
          <TelemetryChart
            data={gdpPcChart}
            type="line"
            series={[{ key: "gdpPc", name: "GDP / Capita (USD)", color: "#38bdf8" }]}
            yAxisFormatter={(v) => formatCompactNumber(v, 1)}
            tooltipFormatter={(v) => formatCurrencyCompact(v)}
          />
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">CO₂ Emissions per Capita (tonnes)</h2>
            <ProvenanceBadge status={data.meta.indicators.status} source="World Bank" />
          </div>
          <TelemetryChart
            data={co2Chart}
            type="bar"
            series={[{ key: "co2", name: "CO₂ (t/person)", color: "#f59e0b" }]}
            yAxisFormatter={(v) => `${v.toFixed(1)}`}
            tooltipFormatter={(v) => `${v.toFixed(2)} tonnes`}
          />
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">Life Expectancy & Internet Adoption (%)</h2>
          <ProvenanceBadge status={data.meta.indicators.status} source="World Bank" />
        </div>
        <TelemetryChart
          data={socialChart}
          type="line"
          series={[
            { key: "life", name: "Life Expectancy (yrs)", color: "#10b981" },
            { key: "internet", name: "Internet Users (%)", color: "#38bdf8" },
          ]}
        />
      </div>
    </div>
  );
}
