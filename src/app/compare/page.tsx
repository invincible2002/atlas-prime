"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Compass,
  Droplets,
  Gauge,
  Globe2,
  Leaf,
  Mountain,
  Sunrise,
  Sunset,
  Wind,
} from "lucide-react";
import { LocationSearchBox } from "@/components/search/LocationSearchBox";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { bearingToCompass, formatUtcOffset, haversineKm, initialBearingDeg } from "@/lib/utilities/geo";
import type { ApiEnvelope, LocationResult, WeatherSnapshot } from "@/types";

interface CompareSlot {
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  country?: string;
}

const DEFAULT_A: CompareSlot = {
  name: "Vijayawada",
  subtitle: "NTR District, Andhra Pradesh, India",
  lat: 16.51915,
  lng: 80.62382,
  country: "India",
};

const DEFAULT_B: CompareSlot = {
  name: "Tokyo",
  subtitle: "Kanto, Japan",
  lat: 35.6762,
  lng: 139.6503,
  country: "Japan",
};

function slotFromLocation(loc: LocationResult): CompareSlot {
  return {
    name: loc.name,
    subtitle: [loc.mandal, loc.district, loc.state, loc.country].filter(Boolean).join(", ") || loc.formattedAddress,
    lat: loc.lat,
    lng: loc.lng,
    country: loc.country,
  };
}

function useSlotWeather(slot: CompareSlot, key: string) {
  return useQuery<ApiEnvelope<WeatherSnapshot | null>>({
    queryKey: ["compare-weather", key, slot.lat.toFixed(3), slot.lng.toFixed(3)],
    queryFn: async () =>
      (
        await fetch(
          `/api/weather?lat=${slot.lat}&lng=${slot.lng}&name=${encodeURIComponent(slot.name)}&country=${encodeURIComponent(slot.country ?? "")}`
        )
      ).json(),
    staleTime: 5 * 60_000,
  });
}

function formatTimeShort(iso?: string): string {
  if (!iso) return "—";
  const part = iso.split("T")[1];
  return part ? part.slice(0, 5) : iso;
}

export default function CompareLocationsPage() {
  const [slotA, setSlotA] = useState<CompareSlot>(DEFAULT_A);
  const [slotB, setSlotB] = useState<CompareSlot>(DEFAULT_B);

  const qa = useSlotWeather(slotA, "a");
  const qb = useSlotWeather(slotB, "b");
  const wa = qa.data?.data ?? null;
  const wb = qb.data?.data ?? null;

  const distanceKm = useMemo(
    () => haversineKm(slotA.lat, slotA.lng, slotB.lat, slotB.lng),
    [slotA, slotB]
  );
  const bearing = useMemo(
    () => initialBearingDeg(slotA.lat, slotA.lng, slotB.lat, slotB.lng),
    [slotA, slotB]
  );

  const timeDiffLabel = useMemo(() => {
    if (wa?.utcOffsetSeconds === undefined || wb?.utcOffsetSeconds === undefined) return "—";
    const diffHrs = (wb.utcOffsetSeconds - wa.utcOffsetSeconds) / 3600;
    if (diffHrs === 0) return "Same time zone";
    return `${slotB.name} is ${diffHrs > 0 ? "+" : ""}${diffHrs}h vs ${slotA.name}`;
  }, [wa, wb, slotA.name, slotB.name]);

  const tempChart = useMemo(() => {
    const days = wa?.daily ?? wb?.daily ?? [];
    return days.map((d, i) => ({
      label: d.date.slice(5),
      aMax: wa?.daily?.[i]?.tempMaxC ?? null,
      bMax: wb?.daily?.[i]?.tempMaxC ?? null,
      aMin: wa?.daily?.[i]?.tempMinC ?? null,
      bMin: wb?.daily?.[i]?.tempMinC ?? null,
    }));
  }, [wa, wb]);

  const swap = () => {
    setSlotA(slotB);
    setSlotB(slotA);
  };

  const renderCard = (slot: CompareSlot, w: WeatherSnapshot | null, loading: boolean, accent: string) => (
    <div className="glass-panel rounded-2xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={`font-mono text-[10px] uppercase tracking-[0.2em] ${accent}`}>
            {slot.lat.toFixed(4)}°, {slot.lng.toFixed(4)}°
          </span>
          <h2 className="mt-1 text-2xl font-bold text-white truncate">{slot.name}</h2>
          <p className="text-xs text-slate-400 line-clamp-2">{slot.subtitle}</p>
        </div>
        <Link
          href={`/globe?lat=${slot.lat}&lng=${slot.lng}&name=${encodeURIComponent(slot.name)}`}
          className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/45"
        >
          <Globe2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Globe
        </Link>
      </div>

      {loading ? (
        <div className="py-10 text-center text-xs font-mono text-slate-400">Loading live telemetry…</div>
      ) : !w ? (
        <div role="alert" className="py-8 text-center text-xs text-rose-300">
          Weather unavailable for these coordinates.
        </div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <p className={`text-5xl font-mono font-bold ${accent}`}>
              {w.current.temperatureC.toFixed(1)}°C
            </p>
            <div className="text-right">
              <p className="text-sm font-medium text-white">{w.current.condition}</p>
              <p className="text-xs text-slate-400">
                Feels {w.current.apparentTemperatureC.toFixed(1)}°C · {formatUtcOffset(w.utcOffsetSeconds)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <span className="flex items-center gap-1 text-slate-400"><Droplets className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />Humidity</span>
              <span className="mt-1 block font-mono text-sm text-white">{w.current.humidityPct}%</span>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <span className="flex items-center gap-1 text-slate-400"><Wind className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />Wind</span>
              <span className="mt-1 block font-mono text-sm text-white">{w.current.windSpeedKmh} km/h</span>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <span className="flex items-center gap-1 text-slate-400"><Gauge className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />Pressure</span>
              <span className="mt-1 block font-mono text-sm text-white">{Math.round(w.current.pressureHpa)} hPa</span>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <span className="flex items-center gap-1 text-slate-400"><Leaf className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />US AQI</span>
              <span className="mt-1 block font-mono text-sm text-white">
                {w.airQuality?.usAqi ?? "N/A"}
              </span>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <span className="flex items-center gap-1 text-slate-400"><Mountain className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />Elevation</span>
              <span className="mt-1 block font-mono text-sm text-white">
                {w.elevationM !== undefined ? `${Math.round(w.elevationM)} m` : "—"}
              </span>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <span className="flex items-center gap-1 text-slate-400"><Sunrise className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />Sun</span>
              <span className="mt-1 block font-mono text-xs text-white">
                {formatTimeShort(w.daily?.[0]?.sunrise)} / {formatTimeShort(w.daily?.[0]?.sunset)}
              </span>
            </div>
          </div>

          {w.airQuality && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 font-mono text-[11px] text-slate-400">
              <span>PM2.5: <span className="text-white">{w.airQuality.pm25?.toFixed(1) ?? "—"}</span></span>
              <span>PM10: <span className="text-white">{w.airQuality.pm10?.toFixed(1) ?? "—"}</span></span>
              <span>O₃: <span className="text-white">{w.airQuality.ozone?.toFixed(0) ?? "—"}</span></span>
              <span className="text-cyan-300">{w.airQuality.category}</span>
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Side-by-Side Analysis
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <ArrowLeftRight className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Compare Locations
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Compare any two cities, rural villages, Indian PIN codes, or coordinates with live telemetry &amp; 7-day forecasts.
          </p>
        </div>
        <ProvenanceBadge status={wa && wb ? "LIVE" : "SAMPLE"} source="Open-Meteo + Precision Geocoding" />
      </div>

      {/* Location Pickers */}
      <div className="glass-panel rounded-2xl p-4 grid gap-4 lg:grid-cols-11 items-start">
        <div className="lg:col-span-5 space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">Location A</p>
          <LocationSearchBox
            compact
            showExamples={false}
            placeholder="Search Location A (city, village, PIN)…"
            onSelect={(loc) => setSlotA(slotFromLocation(loc))}
          />
        </div>
        <div className="lg:col-span-1 flex items-center justify-center lg:pt-6">
          <button
            type="button"
            onClick={swap}
            aria-label="Swap Location A and Location B"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 transition"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="lg:col-span-5 space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-blue-400">Location B</p>
          <LocationSearchBox
            compact
            showExamples={false}
            placeholder="Search Location B (city, village, PIN)…"
            onSelect={(loc) => setSlotB(slotFromLocation(loc))}
          />
        </div>
      </div>

      {/* Distance & Time Delta Strip */}
      <div className="glass-panel rounded-2xl p-4 grid gap-4 sm:grid-cols-3 text-center">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Great-Circle Distance</span>
          <p className="mt-1 font-mono text-xl font-bold text-white">
            {distanceKm.toLocaleString("en-US", { maximumFractionDigits: 1 })} km{" "}
            <span className="text-xs font-normal text-slate-400">
              ({(distanceKm * 0.621371).toLocaleString("en-US", { maximumFractionDigits: 0 })} mi)
            </span>
          </p>
        </div>
        <div>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <Compass className="h-3 w-3 text-cyan-400" aria-hidden="true" />
            Initial Bearing (A → B)
          </span>
          <p className="mt-1 font-mono text-xl font-bold text-cyan-300">
            {bearing.toFixed(0)}° {bearingToCompass(bearing)}
          </p>
        </div>
        <div>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <Sunset className="h-3 w-3 text-amber-400" aria-hidden="true" />
            Time Zone Difference
          </span>
          <p className="mt-1 font-mono text-sm font-semibold text-white pt-1">{timeDiffLabel}</p>
        </div>
      </div>

      {/* Side-by-Side Cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        {renderCard(slotA, wa, qa.isLoading, "text-cyan-300")}
        {renderCard(slotB, wb, qb.isLoading, "text-blue-400")}
      </div>

      {/* 7-Day Temperature Overlay Chart */}
      <div className="glass-panel rounded-2xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">7-Day Temperature Comparison (°C)</h2>
            <p className="text-xs text-slate-400">Daily highs &amp; lows for {slotA.name} vs {slotB.name}</p>
          </div>
          <ProvenanceBadge status="LIVE" source="Open-Meteo Forecast" />
        </div>
        <TelemetryChart
          data={tempChart}
          type="line"
          height={300}
          series={[
            { key: "aMax", name: `${slotA.name} High`, color: "#22d3ee" },
            { key: "bMax", name: `${slotB.name} High`, color: "#3b82f6" },
            { key: "aMin", name: `${slotA.name} Low`, color: "#67e8f9" },
            { key: "bMin", name: `${slotB.name} Low`, color: "#93c5fd" },
          ]}
          tooltipFormatter={(v) => `${v.toFixed(1)}°C`}
        />
      </div>
    </div>
  );
}
