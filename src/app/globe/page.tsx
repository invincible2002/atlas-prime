"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Cloud,
  CloudSun,
  Copy,
  Droplets,
  ExternalLink,
  Flame,
  Globe2,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Network,
  Orbit,
  Pause,
  Play,
  Satellite,
  Search,
  Sparkles,
  Wind,
  X,
  AlertCircle,
} from "lucide-react";
import { GlobeViewport } from "@/components/globe/GlobeViewport";
import type { GlobeSurfaceMode } from "@/components/globe/EarthCanvas";
import { DetailedMap } from "@/components/maps/DetailedMap";
import { LocationSearchBox } from "@/components/search/LocationSearchBox";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { GLOBE_ARCS, GLOBE_HUBS } from "@/constants/globe";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { bearingToCompass } from "@/lib/utilities/geo";
import { cn } from "@/lib/utilities/cn";
import type {
  ApiEnvelope,
  EarthquakeEvent,
  GlobeHub,
  IssTelemetry,
  LocationResult,
  NaturalEvent,
  WeatherSnapshot,
} from "@/types";

function GlobeExplorerInner() {
  const { prefs, hydrated } = usePreferences();
  const searchParams = useSearchParams();
  const [viewMode, setViewMode] = useState<"globe" | "street">("globe");
  const [surfaceMode, setSurfaceMode] = useState<GlobeSurfaceMode>(prefs.defaultMapStyle);
  const [hasToggledSurface, setHasToggledSurface] = useState(false);
  const [appliedPrefSurface, setAppliedPrefSurface] = useState(false);
  if (hydrated && !appliedPrefSurface) {
    setAppliedPrefSurface(true);
    if (!hasToggledSurface && prefs.defaultMapStyle !== surfaceMode) {
      setSurfaceMode(prefs.defaultMapStyle);
    }
  }
  const [satelliteLoading, setSatelliteLoading] = useState(false);
  const [autoTransition, setAutoTransition] = useState(true);
  const [focusLocation, setFocusLocation] = useState<LocationResult | null>(null);
  const [flyingStatus, setFlyingStatus] = useState<string | null>(null);
  const [selectedHub, setSelectedHub] = useState<GlobeHub | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<NaturalEvent | null>(null);
  const [selectedQuake, setSelectedQuake] = useState<EarthquakeEvent | null>(null);
  const [hubFilter, setHubFilter] = useState("");
  const [showClouds, setShowClouds] = useState(true);
  const [showArcs, setShowArcs] = useState(true);
  const [showNightLights, setShowNightLights] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [showQuakes, setShowQuakes] = useState(true);
  const [showPlates, setShowPlates] = useState(true);
  const [quakeMag, setQuakeMag] = useState<"2.5" | "4.5" | "all">("2.5");
  const [quakePeriod, setQuakePeriod] = useState<"day" | "week" | "month">("day");
  const [autoRotate, setAutoRotate] = useState(true);
  const [reverseLoading, setReverseLoading] = useState(false);
  const [coordsCopied, setCoordsCopied] = useState(false);
  // One-shot arm flag: only auto-transition to Street/Satellite after a fresh search while on 3D Globe
  const pendingAutoTransitionRef = useRef(false);

  // Support deep-linking from homepage search bar (/globe?lat=...&lng=...&name=...)
  useEffect(() => {
    pendingAutoTransitionRef.current = false;
    const latStr = searchParams.get("lat");
    const lngStr = searchParams.get("lng");
    const nameStr = searchParams.get("name");
    if (!latStr || !lngStr) return;
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const controller = new AbortController();
    fetch(`/api/location/reverse?lat=${lat}&lng=${lng}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.data) {
          setFocusLocation(json.data as LocationResult);
          setFlyingStatus(`Locking coordinates for ${json.data.name}…`);
        } else {
          setFocusLocation({
            id: `url-${lat}-${lng}`,
            name: nameStr || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
            displayName: nameStr || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            formattedAddress: nameStr || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            lat,
            lng,
            precision: "COORDINATES",
            precisionLabel: "Exact Coordinates",
            uncertaintyRadiusMeters: 25,
            source: "Direct Coordinates",
          });
        }
      })
      .catch(() => {
        // ignore abort
      });
    return () => controller.abort();
  }, [searchParams]);

  const { data: issEnvelope } = useQuery<ApiEnvelope<IssTelemetry | null>>({
    queryKey: ["iss-live"],
    queryFn: async () => (await fetch("/api/space?only=iss")).json(),
    refetchInterval: 15_000,
  });

  const { data: eventsEnvelope } = useQuery<ApiEnvelope<NaturalEvent[]>>({
    queryKey: ["eonet-globe"],
    queryFn: async () => (await fetch("/api/news?type=events")).json(),
    staleTime: 5 * 60_000,
  });

  const { data: quakesEnvelope } = useQuery<ApiEnvelope<EarthquakeEvent[]>>({
    queryKey: ["usgs-quakes", quakeMag, quakePeriod],
    queryFn: async () => (await fetch(`/api/seismic?mag=${quakeMag}&period=${quakePeriod}`)).json(),
    staleTime: 2 * 60_000,
    enabled: showQuakes,
  });

  const {
    data: locationWeatherEnv,
    isLoading: locationWeatherLoading,
    isFetching: locationWeatherFetching,
  } = useQuery<ApiEnvelope<WeatherSnapshot | null>>({
    queryKey: [
      "globe-location-weather",
      focusLocation ? focusLocation.lat.toFixed(3) : null,
      focusLocation ? focusLocation.lng.toFixed(3) : null,
    ],
    enabled: focusLocation !== null,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      if (!focusLocation) throw new Error("No focus location");
      const url = `/api/weather?lat=${focusLocation.lat}&lng=${focusLocation.lng}&name=${encodeURIComponent(focusLocation.name)}&country=${encodeURIComponent(focusLocation.country ?? "")}`;
      return (await fetch(url)).json();
    },
  });

  const iss = issEnvelope?.data ?? null;
  const events = eventsEnvelope?.data ?? [];
  const quakes = quakesEnvelope?.data ?? [];
  const locationWeather = locationWeatherEnv?.data ?? null;
  const filteredHubs = GLOBE_HUBS.filter(
    (h) =>
      h.name.toLowerCase().includes(hubFilter.toLowerCase()) ||
      h.country.toLowerCase().includes(hubFilter.toLowerCase()) ||
      h.region.toLowerCase().includes(hubFilter.toLowerCase())
  );

  const handleSelectSearchLocation = (loc: LocationResult) => {
    const canAutoTransition =
      viewMode === "globe" &&
      autoTransition &&
      loc.precision !== "ADMINISTRATIVE" &&
      loc.type !== "country" &&
      loc.type !== "state";
    pendingAutoTransitionRef.current = canAutoTransition;
    setSelectedHub(null);
    setSelectedEvent(null);
    setSelectedQuake(null);
    setFocusLocation(loc);
    setAutoRotate(false);
    if (viewMode === "globe") {
      setFlyingStatus(
        canAutoTransition
          ? `Orbiting to ${loc.name} — transitioning to satellite street map on arrival…`
          : `Orbiting to ${loc.name} (${loc.lat.toFixed(4)}°, ${loc.lng.toFixed(4)}°)`
      );
    }
  };

  const handleFocusArrived = (loc: LocationResult) => {
    setFlyingStatus(null);
    const shouldZoomToStreet =
      pendingAutoTransitionRef.current &&
      autoTransition &&
      loc.precision !== "ADMINISTRATIVE" &&
      loc.type !== "country" &&
      loc.type !== "state";
    pendingAutoTransitionRef.current = false;
    if (shouldZoomToStreet) {
      setViewMode("street");
    }
  };

  const handleReverseMapClick = async (lat: number, lng: number) => {
    pendingAutoTransitionRef.current = false;
    setReverseLoading(true);
    try {
      const res = await fetch(`/api/location/reverse?lat=${lat}&lng=${lng}`);
      if (res.ok) {
        const json = await res.json();
        if (json?.data) {
          setFocusLocation(json.data as LocationResult);
          setReverseLoading(false);
          return;
        }
      }
      setFocusLocation({
        id: `click-${lat.toFixed(6)}-${lng.toFixed(6)}`,
        name: `${lat.toFixed(5)}°, ${lng.toFixed(5)}°`,
        displayName: `Selected Map Point (${lat.toFixed(6)}, ${lng.toFixed(6)})`,
        formattedAddress: `${lat.toFixed(6)}°, ${lng.toFixed(6)}°`,
        lat,
        lng,
        precision: "COORDINATES",
        precisionLabel: "Exact Clicked Coordinates",
        uncertaintyRadiusMeters: 15,
        source: "Direct Coordinates",
        limitationNote: "No verified address record found at this exact clicked coordinate.",
      });
    } catch {
      // keep existing selection
    } finally {
      setReverseLoading(false);
    }
  };

  return (
    <div className="relative flex flex-col lg:flex-row min-h-[calc(100vh-4rem)] bg-[#03060d]">
      {/* Left Control & Precision Search Sidebar */}
      <aside className="z-30 w-full lg:w-[370px] xl:w-[390px] border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#040914]/94 backdrop-blur-xl p-4 pb-10 flex flex-col gap-4 lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto overscroll-contain">
        <div className="shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-bold tracking-wide text-white flex items-center gap-2">
              <Globe2 className="h-5 w-5 text-cyan-400" aria-hidden="true" />
              Earth Explorer
            </h1>
            <ProvenanceBadge status={iss || events.length > 0 ? "LIVE" : "SAMPLE"} />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Navigate from global 3D orbit down to villages, mandals, PIN codes, roads, and satellite imagery.
          </p>
        </div>

        {/* Precision Global Location Search */}
        <div className="relative z-40 shrink-0 glass-panel rounded-xl p-3 space-y-2.5 border-cyan-400/25">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-400 inline-flex items-center gap-1.5">
              <Search className="h-3 w-3" aria-hidden="true" />
              Precision Location Search
            </span>
            <label className="inline-flex items-center gap-1.5 text-[10px] font-mono text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoTransition}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoTransition(next);
                  if (!next) {
                    pendingAutoTransitionRef.current = false;
                    setFlyingStatus(null);
                  }
                }}
                className="accent-cyan-400 h-3 w-3"
              />
              Auto-zoom map
            </label>
          </div>
          <LocationSearchBox onSelect={handleSelectSearchLocation} compact showExamples inlineDropdown />
        </div>

        {/* View Mode Switcher: 3D Globe vs Detailed Street/Satellite Map */}
        <div className="shrink-0 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#02060f] p-1">
          <button
            type="button"
            onClick={() => {
              pendingAutoTransitionRef.current = false;
              setFlyingStatus(null);
              setViewMode("globe");
            }}
            aria-pressed={viewMode === "globe"}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition",
              viewMode === "globe"
                ? "bg-cyan-400 text-[#020814]"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            )}
          >
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            3D Globe
          </button>
          <button
            type="button"
            onClick={() => {
              pendingAutoTransitionRef.current = false;
              setFlyingStatus(null);
              if (!focusLocation) {
                setFocusLocation({
                  id: "default-ap-vja",
                  name: "Vijayawada",
                  displayName: "Vijayawada, NTR District, Andhra Pradesh, 520001, India",
                  formattedAddress: "Vijayawada, Vijayawada Urban Mandal, NTR District, Andhra Pradesh, 520001, India",
                  locality: "Vijayawada",
                  mandal: "Vijayawada Urban Mandal",
                  district: "NTR District",
                  state: "Andhra Pradesh",
                  country: "India",
                  countryCode: "IN",
                  postalCode: "520001",
                  lat: 16.5191525,
                  lng: 80.6238204,
                  precision: "ADMINISTRATIVE",
                  precisionLabel: "Administrative Boundary",
                  uncertaintyRadiusMeters: 6000,
                  source: "OpenStreetMap Nominatim",
                });
              }
              setViewMode("street");
            }}
            aria-pressed={viewMode === "street"}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition",
              viewMode === "street"
                ? "bg-cyan-400 text-[#020814]"
                : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
            )}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Street / Satellite
          </button>
        </div>

        {/* Globe Layer Controls */}
        {viewMode === "globe" && (
          <div className="shrink-0 glass-panel rounded-xl p-3">
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-2 flex items-center gap-1.5">
              <Layers className="h-3 w-3" aria-hidden="true" />
              3D Globe Layers
            </p>
            <div
              role="group"
              aria-label="3D Globe surface style"
              className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#02060f] p-0.5 mb-2.5 text-[11px] font-mono"
            >
              <button
                type="button"
                onClick={() => {
                  setHasToggledSurface(true);
                  setSurfaceMode("atlas");
                }}
                aria-pressed={surfaceMode === "atlas"}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition",
                  surfaceMode === "atlas"
                    ? "bg-cyan-400/22 text-cyan-100"
                    : "text-slate-400 hover:text-white"
                )}
              >
                <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                Atlas Globe
              </button>
              <button
                type="button"
                onClick={() => {
                  setHasToggledSurface(true);
                  setSurfaceMode("satellite");
                }}
                aria-pressed={surfaceMode === "satellite"}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition",
                  surfaceMode === "satellite"
                    ? "bg-blue-500/30 text-blue-100"
                    : "text-slate-400 hover:text-white"
                )}
              >
                <Satellite className="h-3.5 w-3.5" aria-hidden="true" />
                Satellite Globe
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Clouds", icon: Cloud, active: showClouds, toggle: () => setShowClouds((v) => !v) },
                { label: "Link Arcs", icon: Network, active: showArcs, toggle: () => setShowArcs((v) => !v) },
                { label: "City Lights", icon: Sparkles, active: showNightLights, toggle: () => setShowNightLights((v) => !v) },
                { label: "Live Events", icon: Flame, active: showEvents, toggle: () => setShowEvents((v) => !v) },
                { label: "Seismic", icon: Activity, active: showQuakes, toggle: () => setShowQuakes((v) => !v) },
                { label: "Plates", icon: Layers, active: showPlates, toggle: () => setShowPlates((v) => !v) },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.toggle}
                    aria-pressed={item.active}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition",
                      item.active
                        ? "border-cyan-400/45 bg-cyan-400/12 text-cyan-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            {showQuakes && (
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-[10px] font-mono">
                <select
                  value={quakeMag}
                  onChange={(e) => setQuakeMag(e.target.value as "2.5" | "4.5" | "all")}
                  aria-label="Minimum earthquake magnitude"
                  className="rounded-lg border border-white/12 bg-black/40 px-2 py-1.5 text-slate-200"
                >
                  <option value="all">All Mags</option>
                  <option value="2.5">M 2.5+</option>
                  <option value="4.5">M 4.5+</option>
                </select>
                <select
                  value={quakePeriod}
                  onChange={(e) => setQuakePeriod(e.target.value as "day" | "week" | "month")}
                  aria-label="Earthquake time range"
                  className="rounded-lg border border-white/12 bg-black/40 px-2 py-1.5 text-slate-200"
                >
                  <option value="day">Past 24h ({quakes.length})</option>
                  <option value="week">Past 7d</option>
                  <option value="month">Past 30d</option>
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              aria-pressed={autoRotate}
              className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/40"
            >
              {autoRotate ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{autoRotate ? "Pause Auto-Rotate" : "Resume Auto-Rotate"}</span>
            </button>
          </div>
        )}

        {/* ISS Live Telemetry */}
        <div className="shrink-0 glass-panel rounded-xl p-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.2em] text-sky-300">
              <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
              ISS Live Position
            </span>
            <ProvenanceBadge status={iss ? "LIVE" : "UNAVAILABLE"} />
          </div>
          {iss ? (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <div>
                <span className="block text-[10px] text-slate-500">Coords</span>
                <span className="text-white">{formatCoords(iss.latitude, iss.longitude)}</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Altitude</span>
                <span className="text-cyan-300">{iss.altitudeKm.toFixed(1)} km</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Waiting for WhereTheISS telemetry…</p>
          )}
        </div>

        {/* Reference Hubs quick-jump */}
        <div className="shrink-0 flex flex-col gap-2">
          <label htmlFor="hub-search" className="text-[10px] font-mono uppercase tracking-[0.2em] text-slate-400">
            Global Reference Nodes ({filteredHubs.length})
          </label>
          <input
            id="hub-search"
            type="search"
            value={hubFilter}
            onChange={(e) => setHubFilter(e.target.value)}
            placeholder="Filter reference nodes…"
            className="w-full rounded-lg border border-white/12 bg-black/40 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400"
          />
          <div className="space-y-1 max-h-[260px] overflow-y-auto overscroll-contain pr-1">
            {filteredHubs.map((hub) => {
              const active = selectedHub?.id === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => {
                    pendingAutoTransitionRef.current = false;
                    setFlyingStatus(null);
                    setSelectedEvent(null);
                    setSelectedQuake(null);
                    setFocusLocation(null);
                    setSelectedHub(hub);
                    setViewMode("globe");
                  }}
                  className={cn(
                    "w-full text-left rounded-lg border px-3 py-1.5 transition flex items-center justify-between gap-2",
                    active
                      ? "border-cyan-400/50 bg-cyan-400/12 text-white"
                      : "border-transparent bg-white/[0.02] text-slate-300 hover:bg-white/[0.06]"
                  )}
                >
                  <div>
                    <p className="text-xs font-medium">{hub.name}</p>
                    <p className="text-[10px] text-slate-400">{hub.country}</p>
                  </div>
                  <span className="text-[9px] font-mono uppercase text-cyan-400/80">{hub.type}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Viewport: Seamless 3D Globe ⇄ Detailed Satellite/Street Map */}
      <div className="flex flex-1 flex-col lg:relative lg:block lg:min-h-[calc(100vh-4rem)]">
        {/* Interactive Map / 3D Globe Stage */}
        <div className="relative h-[58vh] min-h-[380px] w-full shrink-0 sm:h-[62vh] lg:absolute lg:inset-0 lg:h-full lg:min-h-0">
          {viewMode === "globe" ? (
            <GlobeViewport
              hubs={GLOBE_HUBS}
              arcs={GLOBE_ARCS}
              events={events}
              quakes={quakes}
              iss={iss}
              selectedHub={selectedHub}
              focusLocation={focusLocation}
              onFocusArrived={handleFocusArrived}
              onSelectHub={(h) => {
                pendingAutoTransitionRef.current = false;
                setFlyingStatus(null);
                setFocusLocation(null);
                setSelectedEvent(null);
                setSelectedQuake(null);
                setSelectedHub(h);
              }}
              onSelectEvent={(e) => {
                pendingAutoTransitionRef.current = false;
                setFlyingStatus(null);
                setFocusLocation(null);
                setSelectedHub(null);
                setSelectedQuake(null);
                setSelectedEvent(e);
              }}
              onSelectQuake={(q) => {
                pendingAutoTransitionRef.current = false;
                setFlyingStatus(null);
                setFocusLocation(null);
                setSelectedHub(null);
                setSelectedEvent(null);
                setSelectedQuake(q);
              }}
              showClouds={showClouds}
              showArcs={showArcs}
              showNightLights={showNightLights}
              showEvents={showEvents}
              showQuakes={showQuakes}
              showPlates={showPlates}
              autoRotate={autoRotate}
              surfaceMode={surfaceMode}
              onSatelliteLoadState={setSatelliteLoading}
              className="h-full w-full absolute inset-0"
            />
          ) : focusLocation ? (
            <DetailedMap
              location={focusLocation}
              onReverseClick={handleReverseMapClick}
              className="h-full w-full absolute inset-0"
            />
          ) : null}

          {/* Legend pill (Globe view only) */}
          {viewMode === "globe" && (
            <>
              <div className="absolute top-4 left-4 z-10 hidden sm:flex items-center gap-4 rounded-full border border-white/10 bg-[#040914]/80 px-4 py-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-300 backdrop-blur-md">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cyan-400" /> Hubs</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rotate-45 bg-rose-400" /> Events</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-orange-400" /> Seismic</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 bg-sky-200" /> ISS</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-white ring-2 ring-cyan-400" /> Target</span>
              </div>
              {surfaceMode === "satellite" && (
                <div className="pointer-events-none absolute bottom-4 left-4 z-10 inline-flex items-center gap-2 rounded-full border border-blue-400/35 bg-[#040914]/85 px-3 py-1 font-mono text-[10px] text-blue-100 backdrop-blur-md">
                  {satelliteLoading ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin text-blue-300" aria-hidden="true" />
                      <span>Loading Satellite Globe texture…</span>
                    </>
                  ) : (
                    <>
                      <Satellite className="h-3 w-3 text-blue-300" aria-hidden="true" />
                      <span>Satellite Globe · NASA Blue Marble</span>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {/* Flight status pill — stacked cleanly beneath the legend pill on sm+ to prevent overlap */}
          {(flyingStatus || reverseLoading) && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 sm:top-14 sm:left-4 sm:translate-x-0 z-20 max-w-[calc(100%-2rem)] sm:max-w-md rounded-full border border-cyan-400/40 bg-[#040a18]/92 px-3.5 py-1.5 text-center sm:text-left text-[11px] font-mono leading-snug text-cyan-200 backdrop-blur-md">
              {reverseLoading ? "Reverse-geocoding selected coordinates…" : flyingStatus}
            </div>
          )}
        </div>

        {/* Precision Location Inspector Card — below map on mobile/tablet, floating on desktop */}
        {focusLocation && (
          <div className="relative mx-3 my-3 z-20 lg:mx-0 lg:my-0 lg:absolute lg:bottom-5 lg:right-5 lg:w-[calc(100%-2.5rem)] lg:max-w-md lg:max-h-[calc(100%-2.5rem)] lg:overflow-y-auto lg:overscroll-contain glass-panel rounded-2xl p-4 sm:p-5 border-cyan-400/40 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider text-cyan-200">
                    <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                    {focusLocation.precisionLabel}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">{focusLocation.source}</span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-white leading-tight">{focusLocation.name}</h2>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">{focusLocation.formattedAddress}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  pendingAutoTransitionRef.current = false;
                  setFocusLocation(null);
                  setFlyingStatus(null);
                  setViewMode("globe");
                }}
                aria-label="Clear selected location"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] border-y border-white/[0.08] py-2.5">
              <div>
                <dt className="text-slate-500 font-mono uppercase text-[9px]">Village / Locality</dt>
                <dd className="text-slate-100">{focusLocation.locality || "Not reported"}</dd>
              </div>
              <div>
                <dt className="text-slate-500 font-mono uppercase text-[9px]">Mandal / Subdistrict</dt>
                <dd className="text-slate-100">{focusLocation.mandal || "Not reported"}</dd>
              </div>
              <div>
                <dt className="text-slate-500 font-mono uppercase text-[9px]">District</dt>
                <dd className="text-slate-100">{focusLocation.district || "Not reported"}</dd>
              </div>
              <div>
                <dt className="text-slate-500 font-mono uppercase text-[9px]">State / Country</dt>
                <dd className="text-slate-100">
                  {[focusLocation.state, focusLocation.country].filter(Boolean).join(", ") || "Not reported"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 font-mono uppercase text-[9px]">Postal / PIN Code</dt>
                <dd className="font-mono text-cyan-300">{focusLocation.postalCode || "Not reported"}</dd>
              </div>
              <div>
                <dt className="text-slate-500 font-mono uppercase text-[9px]">Coordinates</dt>
                <dd className="font-mono text-white">
                  {focusLocation.lat.toFixed(6)}°, {focusLocation.lng.toFixed(6)}°
                </dd>
              </div>
            </dl>

            {/* Inline Live Weather & AQI Telemetry Strip */}
            <div className="rounded-xl border border-white/[0.08] bg-[#02060f]/75 px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-cyan-300">
                  <CloudSun className="h-3 w-3" aria-hidden="true" />
                  Live Weather &amp; AQI
                </span>
                {locationWeatherLoading || locationWeatherFetching ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[9px] text-slate-400">
                    <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                    Syncing…
                  </span>
                ) : (
                  <ProvenanceBadge status={locationWeather ? "LIVE" : "UNAVAILABLE"} />
                )}
              </div>
              {locationWeather ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-200">
                    <span className="font-mono font-bold text-white text-sm">
                      {locationWeather.current.temperatureC.toFixed(1)}°C
                    </span>
                    <span className="text-slate-300">{locationWeather.current.condition}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-300">
                      <Wind className="h-3 w-3 text-sky-300" aria-hidden="true" />
                      {locationWeather.current.windSpeedKmh.toFixed(0)} km/h{" "}
                      {bearingToCompass(locationWeather.current.windDirectionDeg)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-300">
                      <Droplets className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                      {locationWeather.current.humidityPct}%
                    </span>
                  </div>
                  {(() => {
                    const aqi = locationWeather.airQuality?.usAqi;
                    const cat = locationWeather.airQuality?.category ?? "Unavailable";
                    const aqiStyle =
                      aqi === null || aqi === undefined
                        ? "border-white/15 bg-white/5 text-slate-400"
                        : aqi > 200
                          ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                          : aqi > 150
                            ? "border-orange-400/50 bg-orange-500/20 text-orange-200"
                            : aqi > 100
                              ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                              : aqi > 50
                                ? "border-sky-400/45 bg-sky-500/15 text-sky-200"
                                : "border-emerald-400/45 bg-emerald-500/15 text-emerald-200";
                    return (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px]",
                          aqiStyle
                        )}
                      >
                        {aqi !== null && aqi !== undefined ? `AQI ${aqi} · ${cat}` : "AQI N/A"}
                      </span>
                    );
                  })()}
                </div>
              ) : locationWeatherLoading ? (
                <p className="text-[11px] text-slate-400">
                  Fetching Open-Meteo conditions for these coordinates…
                </p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Live weather telemetry unavailable for this coordinate.
                </p>
              )}
            </div>

            {focusLocation.postOfficeMeta && (
              <p className="text-[11px] font-mono text-indigo-200/90">
                India Post: {focusLocation.postOfficeMeta.officeName} ({focusLocation.postOfficeMeta.branchType ?? "Post Office"} · {focusLocation.postOfficeMeta.deliveryStatus ?? "Active"})
              </p>
            )}

            {focusLocation.limitationNote && (
              <p className="flex items-start gap-1.5 text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-lg p-2">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
                <span>{focusLocation.limitationNote}</span>
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {viewMode === "globe" ? (
                <button
                  type="button"
                  onClick={() => {
                    pendingAutoTransitionRef.current = false;
                    setFlyingStatus(null);
                    setViewMode("street");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-[#020814] hover:bg-cyan-300"
                >
                  <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Zoom to Street / Satellite
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    pendingAutoTransitionRef.current = false;
                    setFlyingStatus(null);
                    setViewMode("globe");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Return to 3D Globe
                </button>
              )}
              <Link
                href={`/weather?lat=${focusLocation.lat}&lng=${focusLocation.lng}&name=${encodeURIComponent(focusLocation.name)}&country=${encodeURIComponent(focusLocation.country ?? "")}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:border-cyan-400/40"
              >
                <CloudSun className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                Live Weather
              </Link>
              <Link
                href={`/compare?aLat=${focusLocation.lat.toFixed(5)}&aLng=${focusLocation.lng.toFixed(5)}&aName=${encodeURIComponent(focusLocation.name)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:border-cyan-400/40"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                Compare
              </Link>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`${focusLocation.lat.toFixed(6)}, ${focusLocation.lng.toFixed(6)}`);
                    setCoordsCopied(true);
                    setTimeout(() => setCoordsCopied(false), 1800);
                  } catch {
                    // clipboard unavailable
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
              >
                {coordsCopied ? <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
                {coordsCopied ? "Copied" : "Copy Coords"}
              </button>
              {focusLocation.externalUrl && (
                <a
                  href={focusLocation.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  OSM <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* Selected Hub or Natural Event Inspector (when no search location is focused) */}
        {!focusLocation && (selectedHub || selectedEvent || selectedQuake) && (
          <div className="relative mx-3 my-3 z-20 lg:mx-0 lg:my-0 lg:absolute lg:bottom-5 lg:right-5 lg:w-[calc(100%-2.5rem)] lg:max-w-sm lg:max-h-[calc(100%-2.5rem)] lg:overflow-y-auto lg:overscroll-contain glass-panel rounded-2xl p-4 sm:p-5 border-cyan-400/35">
            {selectedHub ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {selectedHub.type} Node · {selectedHub.region}
                    </span>
                    <h2 className="mt-1 text-lg font-bold text-white">
                      {selectedHub.name}, {selectedHub.country}
                    </h2>
                    <p className="font-mono text-[11px] text-slate-400">
                      {formatCoords(selectedHub.lat, selectedHub.lng)} · {selectedHub.timezone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedHub(null)}
                    aria-label="Close inspector"
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-300">{selectedHub.summary}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href={`/countries/${selectedHub.isoCode}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-[#020814] hover:bg-cyan-300"
                  >
                    Country Profile <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      pendingAutoTransitionRef.current = false;
                      setFlyingStatus(null);
                      setFocusLocation({
                        id: `hub-${selectedHub.id}`,
                        name: selectedHub.name,
                        displayName: `${selectedHub.name}, ${selectedHub.country}`,
                        formattedAddress: `${selectedHub.name}, ${selectedHub.country}`,
                        locality: selectedHub.name,
                        country: selectedHub.country,
                        lat: selectedHub.lat,
                        lng: selectedHub.lng,
                        precision: "ADMINISTRATIVE",
                        precisionLabel: "Reference Hub",
                        uncertaintyRadiusMeters: 5000,
                        source: "Direct Coordinates",
                      });
                      setSelectedHub(null);
                      setViewMode("street");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:border-cyan-400/40"
                  >
                    Satellite View
                  </button>
                </div>
              </>
            ) : selectedEvent ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <ProvenanceBadge status="LIVE" source="NASA EONET v3" />
                    <h2 className="mt-2 text-base font-bold text-white">{selectedEvent.title}</h2>
                    <p className="mt-0.5 font-mono text-[11px] text-amber-300">
                      {selectedEvent.category} · {formatRelativeTime(selectedEvent.date)}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {formatCoords(selectedEvent.lat, selectedEvent.lng)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(null)}
                    aria-label="Close event details"
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {selectedEvent.sourceUrl && (
                  <a
                    href={selectedEvent.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                  >
                    View NASA/agency source <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </>
            ) : selectedQuake ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <ProvenanceBadge status="LIVE" source="USGS Seismic" />
                    <h2 className="mt-2 text-base font-bold text-white">{selectedQuake.title}</h2>
                    <p className="mt-0.5 font-mono text-[11px] text-orange-300">
                      M {selectedQuake.magnitude.toFixed(1)} · Depth {selectedQuake.depthKm} km · {formatRelativeTime(selectedQuake.time)}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {formatCoords(selectedQuake.lat, selectedQuake.lng)}
                    </p>
                    {selectedQuake.tsunami && (
                      <p className="mt-1.5 inline-flex rounded border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] text-rose-200">
                        Tsunami Watch / Alert Flagged
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedQuake(null)}
                    aria-label="Close earthquake details"
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-3">
                  <a
                    href={selectedQuake.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                  >
                    USGS Event Report <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      pendingAutoTransitionRef.current = false;
                      setFlyingStatus(null);
                      setFocusLocation({
                        id: `quake-${selectedQuake.id}`,
                        name: selectedQuake.place,
                        displayName: selectedQuake.title,
                        formattedAddress: `${selectedQuake.place} (M ${selectedQuake.magnitude.toFixed(1)}, Depth ${selectedQuake.depthKm} km)`,
                        lat: selectedQuake.lat,
                        lng: selectedQuake.lng,
                        precision: "COORDINATES",
                        precisionLabel: "USGS Epicenter",
                        uncertaintyRadiusMeters: 5000,
                        source: "Direct Coordinates",
                      });
                      setSelectedQuake(null);
                      setViewMode("street");
                    }}
                    className="text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Satellite View
                  </button>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

export default function GlobeExplorerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#03060d] text-xs font-mono text-cyan-300">
          Initializing ATLAS PRIME Precision Explorer…
        </div>
      }
    >
      <GlobeExplorerInner />
    </Suspense>
  );
}
