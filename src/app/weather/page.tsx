"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Check,
  Clock,
  Cloud,
  CloudRain,
  CloudSun,
  Compass,
  Droplets,
  Flame,
  Gauge,
  Globe2,
  Leaf,
  Moon,
  Mountain,
  Share2,
  Snowflake,
  Star,
  Sun,
  Sunrise,
  Sunset,
  Wind,
} from "lucide-react";
import { DEFAULT_CITIES } from "@/constants/globe";
import { LocationSearchBox } from "@/components/search/LocationSearchBox";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { AirQualityAlert } from "@/components/ui/AirQualityAlert";
import { TelemetryChart } from "@/components/charts/TelemetryChart";
import { WeatherRadarMap } from "@/components/maps/WeatherRadarMap";
import { WorldMap } from "@/components/maps/WorldMap";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { formatCoords } from "@/lib/utilities/format";
import { bearingToCompass, formatLocalTimeFromOffset, formatUtcOffset } from "@/lib/utilities/geo";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, GlobalHubWeather, LocationResult, WeatherSnapshot } from "@/types";

interface FavoriteCity {
  name: string;
  country: string;
  lat: number;
  lng: number;
}

type TempUnit = "C" | "F";
type HourlyTab = "tempWind" | "humidity" | "pressure";
type HubSort = "name" | "hottest" | "coldest" | "windiest" | "aqi";
type HubMapMetric = "temp" | "aqi" | "wind";

const FAV_KEY = "atlas_weather_favorites_v1";
const REGIONS = ["All", "Asia", "Europe", "Americas", "Africa", "Oceania"] as const;

function loadFavorites(): FavoriteCity[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toDisplayTemp(tempC: number, unit: TempUnit): number {
  return unit === "F" ? (tempC * 9) / 5 + 32 : tempC;
}

function fmtTemp(tempC: number, unit: TempUnit, digits = 1): string {
  return `${toDisplayTemp(tempC, unit).toFixed(digits)}°${unit}`;
}

function aqiBadgeClass(aqi: number | null): string {
  if (aqi === null) return "border-white/10 bg-white/[0.04] text-slate-400";
  if (aqi > 200) return "border-rose-500/45 bg-rose-500/15 text-rose-200";
  if (aqi > 150) return "border-orange-400/45 bg-orange-500/15 text-orange-200";
  if (aqi > 100) return "border-amber-400/45 bg-amber-500/15 text-amber-200";
  if (aqi > 50) return "border-yellow-400/35 bg-yellow-500/10 text-yellow-200";
  return "border-emerald-400/35 bg-emerald-500/10 text-emerald-200";
}

function getWeatherZoomForLocation(loc: LocationResult): number {
  switch (loc.precision) {
    case "COORDINATES":
    case "EXACT_ADDRESS":
      return 14;
    case "LANDMARK_BUILDING":
    case "STREET_ROAD":
      return 13.5;
    case "LOCALITY_NEIGHBOURHOOD":
    case "VILLAGE_CENTROID":
      return 12.5;
    case "POSTAL_CODE":
      return 11.5;
    case "ADMINISTRATIVE":
      return loc.type === "country" ? 4.5 : loc.type === "state" ? 6.5 : 9.5;
    default:
      return 9.5;
  }
}

function buildWeatherQuery(loc: FavoriteCity, zoom?: number): string {
  const p = new URLSearchParams();
  p.set("lat", loc.lat.toFixed(4));
  p.set("lng", loc.lng.toFixed(4));
  p.set("name", loc.name);
  if (loc.country) p.set("country", loc.country);
  if (typeof zoom === "number" && Number.isFinite(zoom)) {
    p.set("zoom", zoom.toFixed(1));
  }
  return `?${p.toString()}`;
}

function WeatherContent() {
  const { prefs, hydrated } = usePreferences();
  const sp = useSearchParams();
  const router = useRouter();
  const hasUrlCoords = Boolean(sp.get("lat") && sp.get("lng"));

  const initialZoomRaw = Number(sp.get("zoom"));
  const initialZoom =
    Number.isFinite(initialZoomRaw) && initialZoomRaw >= 2 && initialZoomRaw <= 16
      ? initialZoomRaw
      : 6;

  const [selected, setSelected] = useState<FavoriteCity>({
    name: sp.get("name") || prefs.homeCity.name,
    country: sp.get("country") || prefs.homeCity.country,
    lat: Number(sp.get("lat")) || prefs.homeCity.lat,
    lng: Number(sp.get("lng")) || prefs.homeCity.lng,
  });
  const [mapZoom, setMapZoom] = useState<number>(initialZoom);
  const [focusSeq, setFocusSeq] = useState<number>(0);
  const [searchPrecision, setSearchPrecision] = useState<string | undefined>(undefined);
  const [unit, setUnit] = useState<TempUnit>(prefs.tempUnit);
  const [appliedWeatherPrefs, setAppliedWeatherPrefs] = useState(false);
  if (hydrated && !appliedWeatherPrefs) {
    setAppliedWeatherPrefs(true);
    setUnit(prefs.tempUnit);
    if (!hasUrlCoords) {
      setSelected(prefs.homeCity);
    }
  }
  const [hourlyTab, setHourlyTab] = useState<HourlyTab>("tempWind");
  const [hubRegion, setHubRegion] = useState<string>("All");
  const [hubSort, setHubSort] = useState<HubSort>("name");
  const [hubMapMetric, setHubMapMetric] = useState<HubMapMetric>("temp");
  const [copied, setCopied] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteCity[]>(() => loadFavorites());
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

  const selectLocation = (next: FavoriteCity, zoom = 7.5, precision?: string) => {
    setSelected(next);
    setMapZoom(zoom);
    setSearchPrecision(precision);
    setFocusSeq((s) => s + 1);
    router.replace(`/weather${buildWeatherQuery(next, zoom)}`, { scroll: false });
  };

  const handlePrecisionSelect = (loc: LocationResult) => {
    const nextZoom = getWeatherZoomForLocation(loc);
    selectLocation(
      {
        name: loc.name,
        country: loc.country || loc.state || "",
        lat: loc.lat,
        lng: loc.lng,
      },
      nextZoom,
      loc.precisionLabel
    );
  };

  const isFavorite = favorites.some(
    (f) => Math.abs(f.lat - selected.lat) < 0.05 && Math.abs(f.lng - selected.lng) < 0.05
  );

  const toggleFavorite = () => {
    const next = isFavorite
      ? favorites.filter(
          (f) => !(Math.abs(f.lat - selected.lat) < 0.05 && Math.abs(f.lng - selected.lng) < 0.05)
        )
      : [selected, ...favorites].slice(0, 8);
    setFavorites(next);
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/weather${buildWeatherQuery(selected, mapZoom)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const { data: weatherEnv, isLoading, isError } = useQuery<ApiEnvelope<WeatherSnapshot | null>>({
    queryKey: ["weather-snap", selected.lat.toFixed(3), selected.lng.toFixed(3)],
    queryFn: async () =>
      (
        await fetch(
          `/api/weather?lat=${selected.lat}&lng=${selected.lng}&name=${encodeURIComponent(selected.name)}&country=${encodeURIComponent(selected.country)}`
        )
      ).json(),
    staleTime: 5 * 60_000,
  });

  const { data: hubsEnv, isLoading: loadingHubs } = useQuery<ApiEnvelope<GlobalHubWeather[]>>({
    queryKey: ["global-weather-hubs"],
    queryFn: async () => (await fetch("/api/weather/hubs")).json(),
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
  });

  const { data: favTemps } = useQuery<Record<string, number | null>>({
    queryKey: ["weather-fav-temps", favorites.map((f) => `${f.lat.toFixed(2)},${f.lng.toFixed(2)}`).join("|")],
    queryFn: async () => {
      const entries = await Promise.all(
        favorites.slice(0, 6).map(async (f) => {
          try {
            const r = await fetch(`/api/weather?lat=${f.lat}&lng=${f.lng}&name=${encodeURIComponent(f.name)}`);
            const j = (await r.json()) as ApiEnvelope<WeatherSnapshot | null>;
            return [f.name, j.data?.current.temperatureC ?? null] as const;
          } catch {
            return [f.name, null] as const;
          }
        })
      );
      return Object.fromEntries(entries);
    },
    enabled: favorites.length > 0,
    staleTime: 10 * 60_000,
  });

  const hubs = useMemo(() => hubsEnv?.data ?? [], [hubsEnv]);

  const extremes = useMemo(() => {
    if (hubs.length === 0) return null;
    const warmest = [...hubs].sort((a, b) => b.temperatureC - a.temperatureC)[0];
    const coolest = [...hubs].sort((a, b) => a.temperatureC - b.temperatureC)[0];
    const windiest = [...hubs].sort((a, b) => b.windSpeedKmh - a.windSpeedKmh)[0];
    const withAqi = hubs.filter((h) => h.usAqi !== null);
    const highestAqi = withAqi.sort((a, b) => (b.usAqi ?? 0) - (a.usAqi ?? 0))[0] ?? null;
    return { warmest, coolest, windiest, highestAqi };
  }, [hubs]);

  const filteredHubs = useMemo(() => {
    const base = hubRegion === "All" ? hubs : hubs.filter((h) => h.region === hubRegion);
    const sorted = [...base].sort((a, b) => {
      if (hubSort === "hottest") return b.temperatureC - a.temperatureC;
      if (hubSort === "coldest") return a.temperatureC - b.temperatureC;
      if (hubSort === "windiest") return b.windSpeedKmh - a.windSpeedKmh;
      if (hubSort === "aqi") return (b.usAqi ?? -1) - (a.usAqi ?? -1);
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [hubs, hubRegion, hubSort]);

  const w = weatherEnv?.data ?? null;

  const hourlyData = useMemo(() => {
    return (w?.hourly ?? []).slice(0, 18).map((h) => ({
      label: h.time.split("T")[1]?.slice(0, 5) ?? h.time,
      temp: Number(toDisplayTemp(h.temperatureC, unit).toFixed(1)),
      wind: h.windSpeedKmh,
      humidity: h.humidityPct,
      pressure: Math.round(h.pressureHpa),
    }));
  }, [w, unit]);

  const formatSun = (iso?: string) => iso?.split("T")[1]?.slice(0, 5) ?? "—";

  const handleSelectHub = (hub: GlobalHubWeather) => {
    selectLocation({ name: hub.name, country: hub.country, lat: hub.lat, lng: hub.lng });
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Meteorology &amp; Environment
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <CloudSun className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Global Hub Weather &amp; Live Radar
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time telemetry across 48 major world cities across 5 continents, multi-palette animated precipitation radar, air quality alerts, and precision forecasts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* °C / °F toggle */}
          <div className="inline-flex rounded-lg border border-white/12 bg-[#050c1a] p-0.5 text-xs font-mono">
            {(["C", "F"] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                aria-pressed={unit === u}
                className={cn(
                  "rounded-md px-2.5 py-1 transition",
                  unit === u ? "bg-cyan-400/20 text-cyan-200" : "text-slate-400 hover:text-white"
                )}
              >
                °{u}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={copyShareUrl}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 transition"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Copied" : "Share"}
          </button>

          <Link
            href={`/compare?aLat=${selected.lat.toFixed(4)}&aLng=${selected.lng.toFixed(4)}&aName=${encodeURIComponent(selected.name)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/40"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Compare
          </Link>

          <ProvenanceBadge status={weatherEnv?.meta.status ?? "SAMPLE"} source="Open-Meteo API" />
        </div>
      </div>

      {/* Global Extreme Highlights Strip */}
      {extremes && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => handleSelectHub(extremes.warmest)}
            className="glass-panel glass-panel-hover rounded-2xl p-4 text-left flex items-center justify-between gap-3"
          >
            <div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-orange-300">
                <Flame className="h-3 w-3" aria-hidden="true" /> Warmest Hub
              </span>
              <p className="mt-1 text-sm font-semibold text-white">{extremes.warmest.name}</p>
              <p className="text-[11px] text-slate-400">{extremes.warmest.condition}</p>
            </div>
            <span className="font-mono text-2xl font-bold text-orange-300">
              {fmtTemp(extremes.warmest.temperatureC, unit, 0)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectHub(extremes.coolest)}
            className="glass-panel glass-panel-hover rounded-2xl p-4 text-left flex items-center justify-between gap-3"
          >
            <div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-sky-300">
                <Snowflake className="h-3 w-3" aria-hidden="true" /> Coolest Hub
              </span>
              <p className="mt-1 text-sm font-semibold text-white">{extremes.coolest.name}</p>
              <p className="text-[11px] text-slate-400">{extremes.coolest.condition}</p>
            </div>
            <span className="font-mono text-2xl font-bold text-sky-300">
              {fmtTemp(extremes.coolest.temperatureC, unit, 0)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectHub(extremes.windiest)}
            className="glass-panel glass-panel-hover rounded-2xl p-4 text-left flex items-center justify-between gap-3"
          >
            <div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                <Wind className="h-3 w-3" aria-hidden="true" /> Windiest Hub
              </span>
              <p className="mt-1 text-sm font-semibold text-white">{extremes.windiest.name}</p>
              <p className="text-[11px] text-slate-400">
                Direction {bearingToCompass(extremes.windiest.windDirectionDeg)}
              </p>
            </div>
            <span className="font-mono text-xl font-bold text-cyan-300">
              {Math.round(extremes.windiest.windSpeedKmh)} <span className="text-xs font-normal">km/h</span>
            </span>
          </button>

          {extremes.highestAqi && (
            <button
              type="button"
              onClick={() => handleSelectHub(extremes.highestAqi!)}
              className="glass-panel glass-panel-hover rounded-2xl p-4 text-left flex items-center justify-between gap-3"
            >
              <div>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-rose-300">
                  <Leaf className="h-3 w-3" aria-hidden="true" /> Peak AQI Alert
                </span>
                <p className="mt-1 text-sm font-semibold text-white">{extremes.highestAqi.name}</p>
                <p className="text-[11px] text-slate-400">{extremes.highestAqi.aqiCategory}</p>
              </div>
              <span className="font-mono text-2xl font-bold text-rose-300">
                {extremes.highestAqi.usAqi}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Saved Favorites Strip */}
      {favorites.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-amber-300 inline-flex items-center gap-1 mr-1">
            <Star className="h-3 w-3 fill-amber-300" aria-hidden="true" />
            Saved
          </span>
          {favorites.map((fav) => {
            const temp = favTemps?.[fav.name];
            return (
              <button
                key={`${fav.name}-${fav.lat}`}
                type="button"
                onClick={() => selectLocation(fav)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition",
                  selected.name === fav.name
                    ? "border-amber-400/55 bg-amber-500/15 text-amber-100"
                    : "border-white/12 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40"
                )}
              >
                <span className="font-medium">{fav.name}</span>
                {typeof temp === "number" && (
                  <span className="font-mono text-cyan-300">{fmtTemp(temp, unit, 1)}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Precision Location Search & Quick Presets */}
      <div className="relative z-30 glass-panel rounded-2xl p-4 space-y-3">
        <LocationSearchBox
          compact
          showExamples={false}
          placeholder="Search any city, village, Indian PIN code, or lat/lng for live weather & radar…"
          onSelect={handlePrecisionSelect}
        />

        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {DEFAULT_CITIES.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => selectLocation(c)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-xs transition",
                selected.name === c.name
                  ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {w && (
        <AirQualityAlert
          aqi={w.airQuality?.usAqi}
          locationName={w.locationName}
          pm25={w.airQuality?.pm25}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Current Telemetry */}
        <div className="min-w-0 lg:col-span-5 glass-panel rounded-2xl p-4 sm:p-6 space-y-5 relative">
          {isLoading ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center gap-2 text-center text-sm text-slate-300">
              <span className="h-7 w-7 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin" />
              <p>Fetching live Open-Meteo telemetry for <strong>{selected.name}</strong>…</p>
              <p className="font-mono text-[11px] text-slate-500">Live radar is zooming now</p>
            </div>
          ) : isError || !w ? (
            <div role="alert" className="flex min-h-[300px] items-center justify-center text-center text-sm text-rose-300">
              Weather service unavailable or rate-limited: {weatherEnv?.meta.note ?? "Retry shortly."}
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-cyan-400">
                    <span>{formatCoords(w.lat, w.lng)}</span>
                    <span>· {formatUtcOffset(w.utcOffsetSeconds)}</span>
                    <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-200">
                      {w.current.isDay ? (
                        <Sun className="h-3 w-3 text-amber-300" aria-hidden="true" />
                      ) : (
                        <Moon className="h-3 w-3 text-indigo-300" aria-hidden="true" />
                      )}
                      {w.current.isDay ? "Day" : "Night"}
                    </span>
                  </div>
                  <h2 className="mt-1 text-2xl font-bold text-white truncate">
                    {w.locationName}{w.country ? `, ${w.country}` : ""}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Link
                    href={`/globe?lat=${w.lat}&lng=${w.lng}&name=${encodeURIComponent(w.locationName)}`}
                    aria-label="Open on 3D Globe"
                    className="rounded-xl border border-white/12 bg-white/[0.04] p-2 text-cyan-300 hover:border-cyan-400/50"
                  >
                    <Globe2 className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={toggleFavorite}
                    aria-pressed={isFavorite}
                    aria-label={isFavorite ? `Remove ${w.locationName} from favorites` : `Save ${w.locationName} to favorites`}
                    className={cn(
                      "rounded-xl border p-2 transition",
                      isFavorite
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                        : "border-white/12 bg-white/[0.04] text-slate-400 hover:text-amber-300"
                    )}
                  >
                    <Star className={cn("h-4 w-4", isFavorite && "fill-amber-300")} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div>
                <p className="text-6xl font-mono font-bold text-cyan-300">
                  {fmtTemp(w.current.temperatureC, unit, 1)}
                </p>
                <p className="mt-1 text-base text-slate-200">
                  {w.current.condition} · Feels like {fmtTemp(w.current.apparentTemperatureC, unit, 1)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Droplets className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Humidity</span>
                    <span className="font-mono text-sm text-white">{w.current.humidityPct}%</span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Compass className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Wind</span>
                    <span className="font-mono text-sm text-white">
                      {w.current.windSpeedKmh} km/h {bearingToCompass(w.current.windDirectionDeg)}
                    </span>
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
                  <Cloud className="h-4 w-4 text-slate-300" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Cloud / Rain</span>
                    <span className="font-mono text-sm text-white">
                      {w.current.cloudCoverPct}% · {w.current.precipitationMm} mm
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Sunrise className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Sunrise / Sunset</span>
                    <span className="font-mono text-xs text-white">
                      {formatSun(w.daily?.[0]?.sunrise)} / {formatSun(w.daily?.[0]?.sunset)}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 flex items-center gap-2.5">
                  <Mountain className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                  <div>
                    <span className="block text-slate-400">Elevation</span>
                    <span className="font-mono text-sm text-white">
                      {w.elevationM !== undefined ? `${Math.round(w.elevationM)} m` : "—"}
                    </span>
                  </div>
                </div>
              </div>

              {w.airQuality && (
                <div className="border-t border-white/[0.06] pt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Leaf className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      Air Quality Index (US AQI)
                    </span>
                    <span className={cn("rounded-md border px-2 py-0.5 font-mono text-[11px]", aqiBadgeClass(w.airQuality.usAqi))}>
                      {w.airQuality.usAqi ?? "N/A"} · {w.airQuality.category}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                    <div><span className="block text-slate-500">PM2.5</span><span className="text-white">{w.airQuality.pm25?.toFixed(1) ?? "—"}</span></div>
                    <div><span className="block text-slate-500">PM10</span><span className="text-white">{w.airQuality.pm10?.toFixed(1) ?? "—"}</span></div>
                    <div><span className="block text-slate-500">O₃</span><span className="text-white">{w.airQuality.ozone?.toFixed(0) ?? "—"}</span></div>
                    <div><span className="block text-slate-500">NO₂</span><span className="text-white">{w.airQuality.nitrogenDioxide?.toFixed(1) ?? "—"}</span></div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Live Global Precipitation Radar Console (stays mounted across searches!) */}
        <div className="min-w-0 lg:col-span-7 glass-panel rounded-2xl p-3 sm:p-4">
          <WeatherRadarMap
            lat={selected.lat}
            lng={selected.lng}
            label={selected.name}
            height="420px"
            unit={unit}
            hubs={hubs}
            onSelectHub={handleSelectHub}
            targetZoom={mapZoom}
            focusSeq={focusSeq}
            precisionLabel={searchPrecision}
          />
        </div>
      </div>

      {!isLoading && !isError && w && (
        <>

          {/* Hourly Telemetry Chart with Tabs */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                {hourlyTab === "tempWind"
                  ? `Hourly Temperature (°${unit}) & Wind (km/h)`
                  : hourlyTab === "humidity"
                    ? "Hourly Relative Humidity (%)"
                    : "Hourly Surface Pressure (hPa)"}
              </h2>
              <div className="flex gap-1 text-xs font-mono">
                {(
                  [
                    { id: "tempWind", label: "Temp & Wind" },
                    { id: "humidity", label: "Humidity" },
                    { id: "pressure", label: "Pressure" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setHourlyTab(t.id)}
                    aria-pressed={hourlyTab === t.id}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 transition",
                      hourlyTab === t.id
                        ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {hourlyTab === "tempWind" ? (
              <TelemetryChart
                data={hourlyData}
                type="line"
                series={[
                  { key: "temp", name: `Temperature (°${unit})`, color: "#22d3ee" },
                  { key: "wind", name: "Wind (km/h)", color: "#3b82f6" },
                ]}
                height={260}
              />
            ) : hourlyTab === "humidity" ? (
              <TelemetryChart
                data={hourlyData}
                type="area"
                series={[{ key: "humidity", name: "Humidity (%)", color: "#38bdf8" }]}
                yAxisFormatter={(v) => `${v}%`}
                tooltipFormatter={(v) => `${v}%`}
                height={260}
              />
            ) : (
              <TelemetryChart
                data={hourlyData}
                type="line"
                series={[{ key: "pressure", name: "Pressure (hPa)", color: "#818cf8" }]}
                tooltipFormatter={(v) => `${v} hPa`}
                height={260}
              />
            )}
          </div>

          {/* 7-day Forecast */}
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
            {w.daily.map((d) => (
              <div key={d.date} className="glass-panel rounded-xl p-3.5 text-center space-y-1.5">
                <p className="font-mono text-[11px] text-slate-400">{d.date.slice(5)}</p>
                <p className="text-xs font-medium text-white truncate">{d.condition}</p>
                <p className="font-mono text-sm">
                  <span className="text-cyan-300 font-semibold">{fmtTemp(d.tempMaxC, unit, 0)}</span>
                  <span className="text-slate-500 mx-1">/</span>
                  <span className="text-slate-300">{fmtTemp(d.tempMinC, unit, 0)}</span>
                </p>
                <p className="font-mono text-[10px] text-sky-300/80 inline-flex items-center justify-center gap-1">
                  <CloudRain className="h-3 w-3" aria-hidden="true" />
                  {d.precipitationProbPct}% · {d.windMaxKmh.toFixed(0)} km/h
                </p>
                <p className="font-mono text-[9px] text-slate-500 flex items-center justify-center gap-1">
                  <Sunset className="h-2.5 w-2.5 text-amber-400/70" aria-hidden="true" />
                  {formatSun(d.sunset)}
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Global Weather Hub Network Grid */}
      <section aria-label="Global weather hubs" className="space-y-4 pt-2">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-cyan-400">
              Synchronized Station Network
            </p>
            <h2 className="mt-1 text-xl font-bold text-white">
              Global Weather Hubs ({filteredHubs.length})
            </h2>
            <p className="text-xs text-slate-400">
              Live conditions across ATLAS PRIME monitoring stations worldwide. Click any hub pin or card to load its radar and forecast.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-white/12 bg-[#050c1a] p-0.5 text-[11px] font-mono" role="group" aria-label="Hub map color metric">
              {([
                { id: "temp", label: "Temp" },
                { id: "aqi", label: "US AQI" },
                { id: "wind", label: "Wind" },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setHubMapMetric(m.id)}
                  aria-pressed={hubMapMetric === m.id}
                  className={cn(
                    "rounded-md px-2.5 py-1 transition",
                    hubMapMetric === m.id ? "bg-cyan-400/20 text-cyan-200" : "text-slate-400 hover:text-white"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <ProvenanceBadge status={hubsEnv?.meta.status ?? "SAMPLE"} source="Open-Meteo Batch" />
          </div>
        </div>

        {/* 48-City Interactive Global Weather Map (Atlas & Satellite) */}
        {hubs.length > 0 && (
          <div className="glass-panel rounded-2xl p-4 space-y-2">
            <WorldMap
              height="310px"
              zoomOnMarkerClick
              markerClickZoom={6}
              markers={filteredHubs.map((h) => {
                let color = "#22d3ee";
                let sub = `${fmtTemp(h.temperatureC, unit, 1)} · ${h.condition}`;
                if (hubMapMetric === "temp") {
                  color =
                    h.temperatureC >= 32
                      ? "#f97316"
                      : h.temperatureC >= 22
                        ? "#facc15"
                        : h.temperatureC >= 12
                          ? "#22d3ee"
                          : h.temperatureC >= 0
                            ? "#38bdf8"
                            : "#818cf8";
                } else if (hubMapMetric === "aqi") {
                  const a = h.usAqi ?? -1;
                  color = a > 200 ? "#ef4444" : a > 150 ? "#f97316" : a > 100 ? "#facc15" : a > 50 ? "#a3e635" : a >= 0 ? "#10b981" : "#64748b";
                  sub = `US AQI ${h.usAqi ?? "N/A"} · ${h.aqiCategory}`;
                } else {
                  color = h.windSpeedKmh >= 40 ? "#ef4444" : h.windSpeedKmh >= 25 ? "#f59e0b" : h.windSpeedKmh >= 12 ? "#38bdf8" : "#34d399";
                  sub = `Wind ${h.windSpeedKmh.toFixed(0)} km/h · ${fmtTemp(h.temperatureC, unit, 0)}`;
                }
                return {
                  id: h.id,
                  lat: h.lat,
                  lng: h.lng,
                  label: `${h.name}, ${h.country}`,
                  sublabel: sub,
                  color,
                };
              })}
              onSelectMarker={(m) => {
                const match = hubs.find((h) => h.id === m.id);
                if (match) handleSelectHub(match);
              }}
            />
            <p className="font-mono text-[10px] text-slate-500">
              Showing {filteredHubs.length} monitoring cities colored by{" "}
              {hubMapMetric === "temp" ? "temperature" : hubMapMetric === "aqi" ? "US AQI" : "wind speed"} · Switch Atlas / Satellite in map top-left.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {REGIONS.map((reg) => {
              const count =
                reg === "All"
                  ? hubs.length
                  : hubs.filter((h) => h.region === reg).length;
              return (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setHubRegion(reg)}
                  aria-pressed={hubRegion === reg}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs transition",
                    hubRegion === reg
                      ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {reg}
                  {hubs.length > 0 ? ` (${count})` : ""}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
            {(
              [
                { id: "name", label: "A–Z" },
                { id: "hottest", label: "Hottest" },
                { id: "coldest", label: "Coldest" },
                { id: "windiest", label: "Windiest" },
                { id: "aqi", label: "Worst AQI" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setHubSort(s.id)}
                aria-pressed={hubSort === s.id}
                className={cn(
                  "rounded-lg border px-2.5 py-1 transition",
                  hubSort === s.id
                    ? "border-blue-400/55 bg-blue-500/15 text-blue-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {loadingHubs ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
            Fetching batch telemetry across 48 major world cities in 5 continents…
          </div>
        ) : filteredHubs.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
            No global hub weather telemetry available right now.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {filteredHubs.map((hub) => {
              const active =
                Math.abs(hub.lat - selected.lat) < 0.08 && Math.abs(hub.lng - selected.lng) < 0.08;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => handleSelectHub(hub)}
                  className={cn(
                    "glass-panel glass-panel-hover rounded-2xl p-4 text-left space-y-2.5 transition",
                    active && "border-cyan-400/60 bg-cyan-500/[0.08]"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{hub.name}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {hub.country} · {hub.region}
                      </p>
                    </div>
                    <span className="font-mono text-xl font-bold text-cyan-300 shrink-0">
                      {fmtTemp(hub.temperatureC, unit, 0)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-200 truncate">{hub.condition}</span>
                    {nowMs !== null && (
                      <span className="inline-flex items-center gap-1 font-mono text-slate-400 shrink-0">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatLocalTimeFromOffset(nowMs, hub.utcOffsetSeconds)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 font-mono text-[10px] text-slate-400">
                    <span>{hub.humidityPct}% RH</span>
                    <span>
                      {Math.round(hub.windSpeedKmh)} km/h {bearingToCompass(hub.windDirectionDeg)}
                    </span>
                    <span className={cn("rounded border px-1.5 py-0.5", aqiBadgeClass(hub.usAqi))}>
                      AQI {hub.usAqi ?? "—"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function WeatherPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-16 text-center text-sm text-slate-400">
          Loading global weather hub…
        </div>
      }
    >
      <WeatherContent />
    </Suspense>
  );
}
