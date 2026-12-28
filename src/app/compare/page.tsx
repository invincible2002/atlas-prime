"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Check,
  Clock,
  CloudRain,
  CloudSun,
  Compass,
  Droplets,
  Gauge,
  Globe2,
  Leaf,
  Mountain,
  Plane,
  Share2,
  Sunrise,
  Sunset,
  Wind,
} from "lucide-react";
import { LocationSearchBox } from "@/components/search/LocationSearchBox";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { WorldMap } from "@/components/maps/WorldMap";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { AirQualityAlert } from "@/components/ui/AirQualityAlert";
import {
  bearingToCompass,
  estimateFlightTime,
  formatLocalTimeFromOffset,
  formatUtcOffset,
  greatCircleArcSegments,
  haversineKm,
  initialBearingDeg,
} from "@/lib/utilities/geo";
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

const PRESET_CORRIDORS: Array<{ label: string; a: CompareSlot; b: CompareSlot }> = [
  { label: "Vijayawada ↔ Tokyo", a: DEFAULT_A, b: DEFAULT_B },
  {
    label: "Mumbai ↔ London",
    a: { name: "Mumbai", subtitle: "Maharashtra, India", lat: 19.076, lng: 72.8777, country: "India" },
    b: { name: "London", subtitle: "United Kingdom", lat: 51.5072, lng: -0.1276, country: "United Kingdom" },
  },
  {
    label: "New Delhi ↔ New York",
    a: { name: "New Delhi", subtitle: "Delhi, India", lat: 28.6139, lng: 77.209, country: "India" },
    b: { name: "New York", subtitle: "New York, United States", lat: 40.7128, lng: -74.006, country: "United States" },
  },
  {
    label: "Hyderabad ↔ Singapore",
    a: { name: "Hyderabad", subtitle: "Telangana, India", lat: 17.385, lng: 78.4867, country: "India" },
    b: { name: "Singapore", subtitle: "Singapore", lat: 1.3521, lng: 103.8198, country: "Singapore" },
  },
];

function parseSlot(
  sp: ReturnType<typeof useSearchParams>,
  prefix: "a" | "b",
  fallback: CompareSlot
): CompareSlot {
  const lat = Number(sp.get(`${prefix}Lat`));
  const lng = Number(sp.get(`${prefix}Lng`));
  const name = sp.get(`${prefix}Name`);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && name) {
    return {
      name,
      subtitle: sp.get(`${prefix}Sub`) || `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
      lat,
      lng,
      country: sp.get(`${prefix}Country`) || undefined,
    };
  }
  return fallback;
}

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

function buildCompareQuery(a: CompareSlot, b: CompareSlot): string {
  const p = new URLSearchParams();
  p.set("aLat", a.lat.toFixed(5));
  p.set("aLng", a.lng.toFixed(5));
  p.set("aName", a.name);
  if (a.subtitle) p.set("aSub", a.subtitle);
  p.set("bLat", b.lat.toFixed(5));
  p.set("bLng", b.lng.toFixed(5));
  p.set("bName", b.name);
  if (b.subtitle) p.set("bSub", b.subtitle);
  return `?${p.toString()}`;
}

function CompareLocationsContent() {
  const sp = useSearchParams();
  const router = useRouter();
  const [slotA, setSlotA] = useState<CompareSlot>(() => parseSlot(sp, "a", DEFAULT_A));
  const [slotB, setSlotB] = useState<CompareSlot>(() => parseSlot(sp, "b", DEFAULT_B));
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const init = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(init);
      clearInterval(id);
    };
  }, []);

  const syncPair = (nextA: CompareSlot, nextB: CompareSlot) => {
    setSlotA(nextA);
    setSlotB(nextB);
    router.replace(`/compare${buildCompareQuery(nextA, nextB)}`, { scroll: false });
  };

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
  const flightEst = useMemo(() => estimateFlightTime(distanceKm), [distanceKm]);

  const routeSegments = useMemo(
    () => greatCircleArcSegments(slotA.lat, slotA.lng, slotB.lat, slotB.lng, 64),
    [slotA, slotB]
  );

  const mapView = useMemo((): { center: [number, number]; zoom: number } => {
    const mid = routeSegments[0]?.[Math.floor((routeSegments[0].length - 1) / 2)] ?? [
      (slotA.lng + slotB.lng) / 2,
      (slotA.lat + slotB.lat) / 2,
    ];
    const zoom =
      distanceKm > 10_000
        ? 1.15
        : distanceKm > 5_000
          ? 1.8
          : distanceKm > 2_000
            ? 2.6
            : distanceKm > 600
              ? 3.8
              : 5.2;
    return { center: mid, zoom };
  }, [routeSegments, slotA, slotB, distanceKm]);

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

  const precipChart = useMemo(() => {
    const days = wa?.daily ?? wb?.daily ?? [];
    return days.map((d, i) => ({
      label: d.date.slice(5),
      aPrecip: wa?.daily?.[i]?.precipitationProbPct ?? null,
      bPrecip: wb?.daily?.[i]?.precipitationProbPct ?? null,
    }));
  }, [wa, wb]);

  const swap = () => syncPair(slotB, slotA);

  const copyShareUrl = async () => {
    try {
      const url = `${window.location.origin}/compare${buildCompareQuery(slotA, slotB)}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const renderCard = (slot: CompareSlot, w: WeatherSnapshot | null, loading: boolean, accent: string) => (
    <div className="glass-panel rounded-2xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em]">
            <span className={accent}>
              {slot.lat.toFixed(4)}°, {slot.lng.toFixed(4)}°
            </span>
            {w && nowMs !== null && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-slate-200 tracking-normal">
                <Clock className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                {formatLocalTimeFromOffset(nowMs, w.utcOffsetSeconds)} local
              </span>
            )}
          </div>
          <h2 className="mt-1 text-2xl font-bold text-white truncate">{slot.name}</h2>
          <p className="text-xs text-slate-400 line-clamp-2">{slot.subtitle}</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
          <Link
            href={`/weather?lat=${slot.lat}&lng=${slot.lng}&name=${encodeURIComponent(slot.name)}`}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/45"
          >
            <CloudSun className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            Radar
          </Link>
          <Link
            href={`/globe?lat=${slot.lat}&lng=${slot.lng}&name=${encodeURIComponent(slot.name)}`}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/45"
          >
            <Globe2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Globe
          </Link>
        </div>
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
            Compare any two cities, rural villages, Indian PIN codes, or coordinates with geodesic routes, live telemetry &amp; 7-day forecasts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={copyShareUrl}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 transition"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Link Copied" : "Share Link"}
          </button>
          <ProvenanceBadge status={wa && wb ? "LIVE" : "SAMPLE"} source="Open-Meteo + Precision Geocoding" />
        </div>
      </div>

      {/* Location Pickers + Quick Presets */}
      <div className="relative z-30 glass-panel rounded-2xl p-4 space-y-3">
        <div className="grid gap-4 lg:grid-cols-11 items-start">
          <div className="relative z-20 lg:col-span-5 space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">Location A</p>
            <LocationSearchBox
              compact
              showExamples={false}
              placeholder="Search Location A (city, village, PIN)…"
              onSelect={(loc) => syncPair(slotFromLocation(loc), slotB)}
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
          <div className="relative z-10 lg:col-span-5 space-y-1.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-blue-400">Location B</p>
            <LocationSearchBox
              compact
              showExamples={false}
              placeholder="Search Location B (city, village, PIN)…"
              onSelect={(loc) => syncPair(slotA, slotFromLocation(loc))}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Quick Corridors:</span>
          {PRESET_CORRIDORS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => syncPair(preset.a, preset.b)}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-400/45 hover:text-cyan-200 transition"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Air Quality Health Alerts */}
      <AirQualityAlert aqi={wa?.airQuality?.usAqi} locationName={slotA.name} pm25={wa?.airQuality?.pm25} />
      <AirQualityAlert aqi={wb?.airQuality?.usAqi} locationName={slotB.name} pm25={wb?.airQuality?.pm25} />

      {/* Distance, Bearing, Flight Estimate & Time Delta Strip */}
      <div className="glass-panel rounded-2xl p-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-center">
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
            <Plane className="h-3 w-3 text-sky-400" aria-hidden="true" />
            Est. Direct Flight
          </span>
          <p className="mt-1 font-mono text-xl font-bold text-sky-300">~{flightEst}</p>
        </div>
        <div>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <Sunset className="h-3 w-3 text-amber-400" aria-hidden="true" />
            Time Zone Difference
          </span>
          <p className="mt-1 font-mono text-sm font-semibold text-white pt-1">{timeDiffLabel}</p>
        </div>
      </div>

      {/* Geodesic Route Map */}
      <div className="glass-panel rounded-2xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-sm font-semibold text-white">Geodesic Great-Circle Corridor</h2>
            <p className="text-xs text-slate-400">
              Shortest spherical path across Earth between {slotA.name} and {slotB.name}
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
              {slotA.name}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
              {slotB.name}
            </span>
          </div>
        </div>
        <WorldMap
          height="320px"
          center={mapView.center}
          zoom={mapView.zoom}
          routeSegments={routeSegments}
          markers={[
            {
              id: "slot-a",
              lat: slotA.lat,
              lng: slotA.lng,
              label: slotA.name,
              sublabel: wa ? `${wa.current.temperatureC.toFixed(1)}°C · ${wa.current.condition}` : slotA.subtitle,
              color: "#22d3ee",
            },
            {
              id: "slot-b",
              lat: slotB.lat,
              lng: slotB.lng,
              label: slotB.name,
              sublabel: wb ? `${wb.current.temperatureC.toFixed(1)}°C · ${wb.current.condition}` : slotB.subtitle,
              color: "#3b82f6",
            },
          ]}
        />
      </div>

      {/* Side-by-Side Cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        {renderCard(slotA, wa, qa.isLoading, "text-cyan-300")}
        {renderCard(slotB, wb, qb.isLoading, "text-blue-400")}
      </div>

      {/* 7-Day Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">7-Day Temperature Comparison (°C)</h2>
              <p className="text-xs text-slate-400">Daily highs &amp; lows for {slotA.name} vs {slotB.name}</p>
            </div>
            <ProvenanceBadge status="LIVE" source="Open-Meteo" />
          </div>
          <TelemetryChart
            data={tempChart}
            type="line"
            height={280}
            series={[
              { key: "aMax", name: `${slotA.name} High`, color: "#22d3ee" },
              { key: "bMax", name: `${slotB.name} High`, color: "#3b82f6" },
              { key: "aMin", name: `${slotA.name} Low`, color: "#67e8f9" },
              { key: "bMin", name: `${slotB.name} Low`, color: "#93c5fd" },
            ]}
            tooltipFormatter={(v) => `${v.toFixed(1)}°C`}
          />
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <CloudRain className="h-4 w-4 text-sky-400" aria-hidden="true" />
                7-Day Precipitation Probability (%)
              </h2>
              <p className="text-xs text-slate-400">Daily rain likelihood for {slotA.name} vs {slotB.name}</p>
            </div>
            <ProvenanceBadge status="LIVE" source="Open-Meteo" />
          </div>
          <TelemetryChart
            data={precipChart}
            type="bar"
            height={280}
            series={[
              { key: "aPrecip", name: `${slotA.name} Rain %`, color: "#22d3ee" },
              { key: "bPrecip", name: `${slotB.name} Rain %`, color: "#3b82f6" },
            ]}
            yAxisFormatter={(v) => `${v}%`}
            tooltipFormatter={(v) => `${v}%`}
          />
        </div>
      </div>
    </div>
  );
}

export default function CompareLocationsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-12 text-center text-sm font-mono text-slate-400">
          Loading comparison engine…
        </div>
      }
    >
      <CompareLocationsContent />
    </Suspense>
  );
}
