"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CloudSun, Droplets, Gauge, Search, Wind, Leaf } from "lucide-react";
import { DEFAULT_CITIES } from "@/constants/globe";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { WorldMap } from "@/components/maps/WorldMap";
import { formatCoords } from "@/lib/utilities/format";
import type { ApiEnvelope, WeatherSnapshot } from "@/types";

interface GeoResult {
  id: number;
  name: string;
  country: string;
  admin1: string;
  lat: number;
  lng: number;
}

function WeatherContent() {
  const sp = useSearchParams();
  const [selected, setSelected] = useState({
    name: sp.get("name") || "New Delhi",
    country: sp.get("country") || "India",
    lat: Number(sp.get("lat")) || 28.6139,
    lng: Number(sp.get("lng")) || 77.209,
  });
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const { data: geoRes } = useQuery<{ data: GeoResult[] }>({
    queryKey: ["weather-geo", searchQuery],
    queryFn: async () => (await fetch(`/api/weather?search=${encodeURIComponent(searchQuery)}`)).json(),
    enabled: searchQuery.trim().length >= 2,
  });

  const { data: weatherEnv, isLoading, isError } = useQuery<ApiEnvelope<WeatherSnapshot | null>>({
    queryKey: ["weather-snap", selected.lat, selected.lng],
    queryFn: async () =>
      (
        await fetch(
          `/api/weather?lat=${selected.lat}&lng=${selected.lng}&name=${encodeURIComponent(selected.name)}&country=${encodeURIComponent(selected.country)}`
        )
      ).json(),
    staleTime: 5 * 60_000,
  });

  const w = weatherEnv?.data ?? null;

  const hourlyData = (w?.hourly ?? []).slice(0, 18).map((h) => ({
    label: h.time.split("T")[1]?.slice(0, 5) ?? h.time,
    temp: h.temperatureC,
    wind: h.windSpeedKmh,
  }));

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Meteorology & Environment
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <CloudSun className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Weather Monitoring
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time conditions, 7-day forecasts, atmospheric pressure, wind, and air quality via Open-Meteo.
          </p>
        </div>
        <ProvenanceBadge status={weatherEnv?.meta.status ?? "SAMPLE"} source="Open-Meteo API" />
      </div>

      {/* Location Search & Quick Presets */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchQuery(searchInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" aria-hidden="true" />
            <label htmlFor="city-search" className="visually-hidden">Search city for live weather</label>
            <input
              id="city-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search any city worldwide…"
              className="w-full rounded-xl border border-white/12 bg-black/40 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#020814] hover:bg-cyan-300"
          >
            Search Location
          </button>
        </form>

        {geoRes?.data && geoRes.data.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {geoRes.data.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelected({ name: r.name, country: r.country, lat: r.lat, lng: r.lng });
                  setSearchQuery("");
                }}
                className="rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-200 hover:bg-cyan-500/20"
              >
                {r.name}{r.admin1 ? `, ${r.admin1}` : ""} ({r.country})
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 pt-1">
          {DEFAULT_CITIES.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setSelected(c)}
              className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                selected.name === c.name
                  ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="glass-panel rounded-2xl p-12 text-center text-sm text-slate-400">
          Fetching live Open-Meteo telemetry for {selected.name}…
        </div>
      ) : isError || !w ? (
        <div role="alert" className="glass-panel rounded-2xl p-12 text-center text-sm text-rose-300">
          Weather service unavailable or rate-limited: {weatherEnv?.meta.note ?? "Retry shortly."}
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Current Telemetry */}
            <div className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-5">
              <div>
                <p className="font-mono text-xs text-cyan-400">
                  {formatCoords(w.lat, w.lng)} · {w.timezone}
                </p>
                <h2 className="mt-1 text-2xl font-bold text-white">
                  {w.locationName}{w.country ? `, ${w.country}` : ""}
                </h2>
                <p className="mt-4 text-6xl font-mono font-bold text-cyan-300">
                  {w.current.temperatureC.toFixed(1)}°C
                </p>
                <p className="mt-1 text-base text-slate-200">
                  {w.current.condition} · Feels like {w.current.apparentTemperatureC.toFixed(1)}°C
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Droplets className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Humidity</span>
                    <span className="font-mono text-sm text-white">{w.current.humidityPct}%</span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Wind className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Wind Speed</span>
                    <span className="font-mono text-sm text-white">{w.current.windSpeedKmh} km/h</span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Gauge className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Pressure</span>
                    <span className="font-mono text-sm text-white">{Math.round(w.current.pressureHpa)} hPa</span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Leaf className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">US AQI</span>
                    <span className="font-mono text-sm text-white">
                      {w.airQuality?.usAqi ?? "N/A"} {w.airQuality?.category ? `(${w.airQuality.category})` : ""}
                    </span>
                  </div>
                </div>
              </div>

              {w.airQuality && (
                <div className="border-t border-white/[0.06] pt-3 grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                  <div><span className="block text-slate-500">PM2.5</span><span className="text-white">{w.airQuality.pm25?.toFixed(1) ?? "—"}</span></div>
                  <div><span className="block text-slate-500">PM10</span><span className="text-white">{w.airQuality.pm10?.toFixed(1) ?? "—"}</span></div>
                  <div><span className="block text-slate-500">O₃</span><span className="text-white">{w.airQuality.ozone?.toFixed(0) ?? "—"}</span></div>
                  <div><span className="block text-slate-500">NO₂</span><span className="text-white">{w.airQuality.nitrogenDioxide?.toFixed(1) ?? "—"}</span></div>
                </div>
              )}
            </div>

            {/* Map */}
            <div className="lg:col-span-7 glass-panel rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-semibold text-white">Station Coordinates Map</h2>
              <WorldMap
                center={[w.lng, w.lat]}
                zoom={4.2}
                height="340px"
                markers={[
                  {
                    id: "active-station",
                    lat: w.lat,
                    lng: w.lng,
                    label: `${w.locationName} (${w.current.temperatureC.toFixed(1)}°C)`,
                    sublabel: w.current.condition,
                    color: "#22d3ee",
                  },
                ]}
              />
            </div>
          </div>

          {/* Hourly Chart */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-white">Hourly Temperature (°C) & Wind (km/h)</h2>
            <TelemetryChart
              data={hourlyData}
              type="line"
              series={[
                { key: "temp", name: "Temperature (°C)", color: "#22d3ee" },
                { key: "wind", name: "Wind (km/h)", color: "#3b82f6" },
              ]}
              height={260}
            />
          </div>

          {/* 7-day Forecast */}
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
            {w.daily.map((d) => (
              <div key={d.date} className="glass-panel rounded-xl p-3.5 text-center space-y-1.5">
                <p className="font-mono text-[11px] text-slate-400">{d.date.slice(5)}</p>
                <p className="text-xs font-medium text-white truncate">{d.condition}</p>
                <p className="font-mono text-sm">
                  <span className="text-cyan-300 font-semibold">{d.tempMaxC.toFixed(0)}°</span>
                  <span className="text-slate-500 mx-1">/</span>
                  <span className="text-slate-300">{d.tempMinC.toFixed(0)}°</span>
                </p>
                <p className="font-mono text-[10px] text-sky-300/80">
                  Rain {d.precipitationProbPct}% · {d.windMaxKmh.toFixed(0)} km/h
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function WeatherPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1440px] px-4 py-16 text-center text-sm text-slate-400">Loading weather station…</div>}>
      <WeatherContent />
    </Suspense>
  );
}
