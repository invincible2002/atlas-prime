"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  Globe2,
  Layers,
  Map as MapIcon,
  MapPin,
  Pause,
  Play,
  Radio,
  Satellite,
  Wind,
} from "lucide-react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { AtmosphericOverlay } from "@/components/maps/AtmosphericOverlay";
import { MAP_ATTRIBUTIONS, MAP_TILE_SOURCES } from "@/lib/maps/config";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, AtmosphericGrid, GlobalHubWeather, RadarMeta } from "@/types";

interface WeatherRadarMapProps {
  lat: number;
  lng: number;
  label: string;
  height?: string;
  unit?: "C" | "F";
  hubs?: GlobalHubWeather[];
  onSelectHub?: (hub: GlobalHubWeather) => void;
  targetZoom?: number;
  focusSeq?: number;
  precisionLabel?: string;
}

type RadarScheme = 2 | 4 | 6;
type BaseStyle = "dark" | "streets" | "satellite";
type SpeedPreset = { label: string; ms: number; mult: number };

const SCHEMES: Array<{ id: RadarScheme; label: string; legend: string }> = [
  {
    id: 2,
    label: "Universal Blue",
    legend: "linear-gradient(90deg, #38bdf8 0%, #2563eb 38%, #eab308 68%, #ef4444 100%)",
  },
  {
    id: 4,
    label: "Weather Ch.",
    legend: "linear-gradient(90deg, #4ade80 0%, #16a34a 30%, #facc15 62%, #dc2626 88%, #c084fc 100%)",
  },
  {
    id: 6,
    label: "NEXRAD",
    legend: "linear-gradient(90deg, #22d3ee 0%, #22c55e 32%, #facc15 62%, #ef4444 85%, #d946ef 100%)",
  },
];

const SPEEDS: SpeedPreset[] = [
  { label: "0.5×", ms: 1600, mult: 0.55 },
  { label: "1×", ms: 1050, mult: 1.0 },
  { label: "2×", ms: 580, mult: 1.85 },
];

// RainViewer free public radar tiles support native zoom up to 7; MapLibre smoothly over-zooms beyond z=7
const RAINVIEWER_MAX_NATIVE_ZOOM = 7;

function formatTempShort(tempC: number, unit: "C" | "F"): string {
  const val = unit === "F" ? (tempC * 9) / 5 + 32 : tempC;
  return `${Math.round(val)}°${unit}`;
}

function tempBorderColor(tempC: number): string {
  if (tempC >= 32) return "#f97316";
  if (tempC >= 22) return "#facc15";
  if (tempC >= 12) return "#22d3ee";
  if (tempC >= 0) return "#38bdf8";
  return "#818cf8";
}

function WeatherRadarInner({
  lat,
  lng,
  label,
  height = "420px",
  unit = "C",
  hubs = [],
  onSelectHub,
  targetZoom = 6,
  focusSeq = 0,
  precisionLabel,
}: WeatherRadarMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const hubMarkersRef = useRef<maplibregl.Marker[]>([]);

  // Double-buffer state for flicker-free cross-fade radar playback
  const activeBufRef = useRef<0 | 1>(0);
  const fadeRafRef = useRef<number>(0);
  const opacityRef = useRef<number>(0.7);
  const appliedUrlRef = useRef<string>("");
  const lastFocusSeqRef = useRef<number>(focusSeq);
  const hasMountedViewRef = useRef(false);

  const [viewMode, setViewMode] = useState<"local" | "global">("local");
  const [prevFocusSeq, setPrevFocusSeq] = useState<number>(focusSeq);
  if (focusSeq !== prevFocusSeq) {
    setPrevFocusSeq(focusSeq);
    if (viewMode !== "local") {
      setViewMode("local");
    }
  }
  const [zoomLevel, setZoomLevel] = useState<number>(targetZoom);
  const [baseStyle, setBaseStyle] = useState<BaseStyle>("dark");
  const [scheme, setScheme] = useState<RadarScheme>(2);
  const [opacity, setOpacity] = useState(0.7);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [showRadar, setShowRadar] = useState(true);
  const [showSatPrecip, setShowSatPrecip] = useState(false);
  const [showClouds, setShowClouds] = useState(true);
  const [showWind, setShowWind] = useState(true);
  const [showRainFx, setShowRainFx] = useState(true);

  useEffect(() => {
    opacityRef.current = opacity;
  }, [opacity]);

  const { data: radarEnv } = useQuery<ApiEnvelope<RadarMeta | null>>({
    queryKey: ["rainviewer-radar"],
    queryFn: async () => (await fetch("/api/radar")).json(),
    staleTime: 3 * 60_000,
    refetchInterval: 5 * 60_000,
  });

  // Fetch global or regional live Open-Meteo wind / cloud cover / precipitation vectors
  const gridQueryKey =
    viewMode === "global"
      ? "global"
      : `${Math.round(lng / 5) * 5 - 20},${Math.round(lat / 5) * 5 - 15},${Math.round(lng / 5) * 5 + 20},${Math.round(lat / 5) * 5 + 15}`;

  const { data: gridEnv } = useQuery<ApiEnvelope<AtmosphericGrid | null>>({
    queryKey: ["atmospheric-grid", gridQueryKey],
    queryFn: async () => {
      const url =
        viewMode === "global"
          ? "/api/weather/grid"
          : `/api/weather/grid?bbox=${encodeURIComponent(gridQueryKey)}`;
      return (await fetch(url)).json();
    },
    staleTime: 10 * 60_000,
  });

  const frames = radarEnv?.data?.past ?? [];
  const host = radarEnv?.data?.host ?? "https://tilecache.rainviewer.com";
  const safeIdx = frames.length > 0 ? frameIdx % frames.length : 0;
  const currentFrame = frames.length > 0 ? frames[safeIdx] : null;
  const activeScheme = SCHEMES.find((s) => s.id === scheme) ?? SCHEMES[0];

  useEffect(() => {
    if (!playing || frames.length <= 1 || !showRadar) return;
    const id = setInterval(() => {
      setFrameIdx((i) => (i + 1) % frames.length);
    }, SPEEDS[speedIdx].ms);
    return () => clearInterval(id);
  }, [playing, frames.length, showRadar, speedIdx]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          "base-dark": {
            type: "raster",
            tiles: [MAP_TILE_SOURCES.esriDarkBase],
            tileSize: 256,
            maxzoom: 16,
          },
          "dark-labels": {
            type: "raster",
            tiles: [MAP_TILE_SOURCES.esriDarkLabels],
            tileSize: 256,
            maxzoom: 16,
          },
          "base-streets": {
            type: "raster",
            tiles: [MAP_TILE_SOURCES.esriStreetMap],
            tileSize: 256,
            maxzoom: 19,
          },
          "base-sat": {
            type: "raster",
            tiles: [MAP_TILE_SOURCES.esriImagery],
            tileSize: 256,
            maxzoom: 19,
          },
          "sat-transport": {
            type: "raster",
            tiles: [MAP_TILE_SOURCES.esriTransportation],
            tileSize: 256,
            maxzoom: 19,
          },
          "sat-labels": {
            type: "raster",
            tiles: [MAP_TILE_SOURCES.esriBoundariesLabels],
            tileSize: 256,
            maxzoom: 19,
          },
          "gibs-imerg": {
            type: "raster",
            tiles: [
              "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png",
            ],
            tileSize: 256,
            maxzoom: 6,
          },
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#040914" } },
          { id: "base-dark-layer", type: "raster", source: "base-dark" },
          {
            id: "base-streets-layer",
            type: "raster",
            source: "base-streets",
            layout: { visibility: "none" },
          },
          {
            id: "base-sat-layer",
            type: "raster",
            source: "base-sat",
            layout: { visibility: "none" },
          },
          {
            id: "sat-transport-layer",
            type: "raster",
            source: "sat-transport",
            minzoom: 8,
            layout: { visibility: "none" },
            paint: { "raster-opacity": 0.78 },
          },
          {
            id: "gibs-imerg-layer",
            type: "raster",
            source: "gibs-imerg",
            layout: { visibility: "none" },
            paint: { "raster-opacity": 0.65 },
          },
          {
            id: "dark-labels-layer",
            type: "raster",
            source: "dark-labels",
            paint: { "raster-opacity": 0.92 },
          },
          {
            id: "sat-labels-layer",
            type: "raster",
            source: "sat-labels",
            layout: { visibility: "none" },
            paint: { "raster-opacity": 0.92 },
          },
        ],
      },
      center: [lng, lat],
      zoom: targetZoom,
      minZoom: 1,
      maxZoom: 18,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("zoom", () => {
      setZoomLevel(map.getZoom());
    });
    mapRef.current = map;

    return () => {
      cancelAnimationFrame(fadeRafRef.current);
      hubMarkersRef.current.forEach((m) => m.remove());
      hubMarkersRef.current = [];
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap visibility immediately (even while tiles are still loading)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const syncBase = () => {
      if (!map.getLayer("base-dark-layer") || !map.getLayer("base-sat-layer")) return;
      map.setLayoutProperty("base-dark-layer", "visibility", baseStyle === "dark" ? "visible" : "none");
      map.setLayoutProperty("dark-labels-layer", "visibility", baseStyle === "dark" ? "visible" : "none");
      if (map.getLayer("base-streets-layer")) {
        map.setLayoutProperty("base-streets-layer", "visibility", baseStyle === "streets" ? "visible" : "none");
      }
      map.setLayoutProperty("base-sat-layer", "visibility", baseStyle === "satellite" ? "visible" : "none");
      if (map.getLayer("sat-transport-layer")) {
        map.setLayoutProperty("sat-transport-layer", "visibility", baseStyle === "satellite" ? "visible" : "none");
      }
      map.setLayoutProperty("sat-labels-layer", "visibility", baseStyle === "satellite" ? "visible" : "none");
    };
    syncBase();
    map.once("load", syncBase);
    return () => {
      map.off("load", syncBase);
    };
  }, [baseStyle]);

  // Toggle NASA GIBS global satellite precipitation rate layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const syncSatPrecip = () => {
      if (!map.getLayer("gibs-imerg-layer")) return;
      map.setLayoutProperty("gibs-imerg-layer", "visibility", showSatPrecip ? "visible" : "none");
    };
    syncSatPrecip();
    map.once("load", syncSatPrecip);
    return () => {
      map.off("load", syncSatPrecip);
    };
  }, [showSatPrecip]);

  // Move camera on explicit search/selection (focusSeq) or manual Local/Global toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const isNewSearch = focusSeq !== lastFocusSeqRef.current;
    if (isNewSearch) {
      lastFocusSeqRef.current = focusSeq;
      hasMountedViewRef.current = true;
      map.flyTo({ center: [lng, lat], zoom: targetZoom, duration: 900 });
      return;
    }

    if (!hasMountedViewRef.current) {
      hasMountedViewRef.current = true;
      return;
    }

    if (viewMode === "global") {
      map.flyTo({ center: [22, 16], zoom: 1.4, duration: 750 });
    } else {
      map.flyTo({ center: [lng, lat], zoom: targetZoom, duration: 850 });
    }
  }, [viewMode, lat, lng, targetZoom, focusSeq]);

  // Focused location pin (hidden when a global hub pill already occupies these coordinates)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerRef.current?.remove();
    markerRef.current = null;

    const coveredByHub = hubs.some(
      (h) => Math.abs(h.lat - lat) < 0.1 && Math.abs(h.lng - lng) < 0.1
    );
    if (coveredByHub) return;

    const el = document.createElement("div");
    el.style.width = "14px";
    el.style.height = "14px";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#22d3ee";
    el.style.border = "2px solid #020814";
    el.style.boxShadow = "0 0 14px #22d3ee";
    markerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([lng, lat])
      .setPopup(new maplibregl.Popup({ offset: 14, closeButton: false }).setText(label))
      .addTo(map);
  }, [lat, lng, label, hubs]);

  // Interactive Global Hub temperature pill markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    hubMarkersRef.current.forEach((m) => m.remove());
    hubMarkersRef.current = [];

    if (hubs.length === 0) return;

    hubs.forEach((hub) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const borderCol = tempBorderColor(hub.temperatureC);
      const isSelected = Math.abs(hub.lat - lat) < 0.1 && Math.abs(hub.lng - lng) < 0.1;

      btn.setAttribute("aria-label", `${hub.name}: ${formatTempShort(hub.temperatureC, unit)}, ${hub.condition}`);
      btn.style.display = "inline-flex";
      btn.style.alignItems = "center";
      btn.style.gap = "5px";
      btn.style.padding = "3px 8px";
      btn.style.borderRadius = "9999px";
      btn.style.fontSize = "10px";
      btn.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, monospace";
      btn.style.fontWeight = "700";
      btn.style.color = "#f8fafc";
      btn.style.backgroundColor = isSelected ? "rgba(8, 47, 73, 0.92)" : "rgba(4, 10, 24, 0.88)";
      btn.style.border = `1.5px solid ${isSelected ? "#22d3ee" : borderCol}`;
      btn.style.boxShadow = isSelected ? "0 0 14px rgba(34,211,238,0.65)" : "0 2px 6px rgba(0,0,0,0.45)";
      btn.style.cursor = "pointer";
      btn.style.whiteSpace = "nowrap";

      const dotColor =
        hub.usAqi !== null && hub.usAqi > 150
          ? "#ef4444"
          : hub.usAqi !== null && hub.usAqi > 100
            ? "#f59e0b"
            : "#22c55e";

      const dot = document.createElement("span");
      dot.style.width = "6px";
      dot.style.height = "6px";
      dot.style.borderRadius = "9999px";
      dot.style.backgroundColor = dotColor;
      btn.appendChild(dot);

      const text = document.createElement("span");
      text.textContent =
        viewMode === "global"
          ? formatTempShort(hub.temperatureC, unit)
          : `${hub.name} ${formatTempShort(hub.temperatureC, unit)}`;
      btn.appendChild(text);

      btn.addEventListener("click", () => {
        onSelectHub?.(hub);
      });

      const marker = new maplibregl.Marker({ element: btn })
        .setLngLat([hub.lng, hub.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 14, closeButton: false }).setHTML(
            `<div style="min-width:150px">
              <div style="font-size:12px;font-weight:700;color:#f0f6ff">${hub.name.replace(/</g, "&lt;")}</div>
              <div style="font-size:11px;color:#cbd5e1;margin-top:2px">${formatTempShort(hub.temperatureC, unit)} · ${hub.condition.replace(/</g, "&lt;")}</div>
              <div style="font-size:10px;color:#94a3b8;margin-top:2px">Wind ${Math.round(hub.windSpeedKmh)} km/h · Hum ${hub.humidityPct}%${hub.usAqi !== null ? ` · AQI ${hub.usAqi}` : ""}</div>
            </div>`
          )
        )
        .addTo(map);
      hubMarkersRef.current.push(marker);
    });
  }, [hubs, unit, viewMode, lat, lng, onSelectHub]);

  // Double-buffered cross-fade precipitation radar (512px tiles capped strictly at maxzoom 7)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const hideBoth = () => {
      for (const id of ["radar-buf-0", "radar-buf-1"]) {
        if (map.getLayer(id)) {
          map.setPaintProperty(id, "raster-opacity", 0);
        }
      }
      appliedUrlRef.current = "";
    };

    if (!showRadar || !currentFrame) {
      cancelAnimationFrame(fadeRafRef.current);
      hideBoth();
      return;
    }

    const nextTileUrl = `${host}${currentFrame.path}/512/{z}/{x}/{y}/${scheme}/1_1.png`;
    if (appliedUrlRef.current === nextTileUrl) return;

    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const runSwap = () => {
      if (cancelled || !map.getLayer("dark-labels-layer")) return;

      const prevBuf = activeBufRef.current;
      const nextBuf: 0 | 1 = prevBuf === 0 ? 1 : 0;
      const prevLayerId = `radar-buf-${prevBuf}`;
      const nextLayerId = `radar-buf-${nextBuf}`;
      const nextSrcId = `radar-src-${nextBuf}`;
      const beforeId = map.getLayer("dark-labels-layer") ? "dark-labels-layer" : undefined;

      const src = map.getSource(nextSrcId) as maplibregl.RasterTileSource | undefined;
      if (src) {
        src.setTiles([nextTileUrl]);
      } else {
        map.addSource(nextSrcId, {
          type: "raster",
          tiles: [nextTileUrl],
          tileSize: 512,
          maxzoom: RAINVIEWER_MAX_NATIVE_ZOOM,
        });
        map.addLayer(
          {
            id: nextLayerId,
            type: "raster",
            source: nextSrcId,
            paint: {
              "raster-opacity": 0,
              "raster-fade-duration": 0,
            },
          },
          beforeId
        );
      }

      appliedUrlRef.current = nextTileUrl;
      activeBufRef.current = nextBuf;

      const startCrossFade = () => {
        if (cancelled) return;
        cancelAnimationFrame(fadeRafRef.current);
        const start = performance.now();
        const duration = 380;

        const step = (now: number) => {
          if (cancelled) return;
          const t = Math.min(1, (now - start) / duration);
          const eased = t * t * (3 - 2 * t);
          const target = opacityRef.current;

          if (map.getLayer(nextLayerId)) {
            map.setPaintProperty(nextLayerId, "raster-opacity", target * eased);
          }
          if (map.getLayer(prevLayerId)) {
            map.setPaintProperty(prevLayerId, "raster-opacity", target * (1 - eased));
          }
          if (t < 1) {
            fadeRafRef.current = requestAnimationFrame(step);
          }
        };
        fadeRafRef.current = requestAnimationFrame(step);
      };

      const onSourceData = (ev: maplibregl.MapSourceDataEvent) => {
        if (ev.sourceId === nextSrcId && ev.isSourceLoaded) {
          map.off("sourcedata", onSourceData);
          if (fallbackTimer) clearTimeout(fallbackTimer);
          startCrossFade();
        }
      };
      map.on("sourcedata", onSourceData);
      fallbackTimer = setTimeout(() => {
        map.off("sourcedata", onSourceData);
        startCrossFade();
      }, 420);
    };

    if (map.getLayer("dark-labels-layer")) {
      runSwap();
    } else {
      map.once("load", runSwap);
    }

    return () => {
      cancelled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      map.off("load", runSwap);
    };
  }, [host, currentFrame, showRadar, scheme]);

  // Smooth opacity slider updates across active radar buffer, satellite precip, and atmospheric canvas
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    cancelAnimationFrame(fadeRafRef.current);
    const activeLayer = `radar-buf-${activeBufRef.current}`;
    const inactiveLayer = `radar-buf-${activeBufRef.current === 0 ? 1 : 0}`;
    if (map.getLayer(activeLayer)) {
      map.setPaintProperty(activeLayer, "raster-opacity", showRadar ? opacity : 0);
    }
    if (map.getLayer(inactiveLayer)) {
      map.setPaintProperty(inactiveLayer, "raster-opacity", 0);
    }
    if (map.getLayer("gibs-imerg-layer")) {
      map.setPaintProperty("gibs-imerg-layer", "raster-opacity", showSatPrecip ? opacity : 0);
    }
  }, [opacity, showRadar, showSatPrecip]);

  const timeLabel = currentFrame
    ? new Date(currentFrame.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "—";

  const relativeLabel =
    currentFrame && frames.length > 0
      ? (() => {
          const latest = frames[frames.length - 1].time;
          const diffMin = Math.round((latest - currentFrame.time) / 60);
          return diffMin <= 0 ? "Latest" : `−${diffMin}m`;
        })()
      : "";

  const stepFrame = (delta: number) => {
    if (frames.length === 0) return;
    setPlaying(false);
    setFrameIdx((i) => (i + delta + frames.length) % frames.length);
  };

  return (
    <div className="space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">
            {viewMode === "global" ? "Global Live Radar & Atmospheric Motion" : "Live Precipitation Radar & Motion"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-white/12 bg-black/40 p-0.5 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setViewMode("local")}
              aria-pressed={viewMode === "local"}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 transition",
                viewMode === "local" ? "bg-cyan-400/20 text-cyan-200" : "text-slate-400 hover:text-white"
              )}
            >
              <MapPin className="h-3 w-3" aria-hidden="true" />
              Local
            </button>
            <button
              type="button"
              onClick={() => setViewMode("global")}
              aria-pressed={viewMode === "global"}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 transition",
                viewMode === "global" ? "bg-cyan-400/20 text-cyan-200" : "text-slate-400 hover:text-white"
              )}
            >
              <Globe2 className="h-3 w-3" aria-hidden="true" />
              Global
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowRadar((v) => !v)}
            aria-pressed={showRadar}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-[11px] font-mono transition",
              showRadar
                ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                : "border-white/15 bg-white/[0.04] text-slate-400"
            )}
          >
            {showRadar ? "Radar ON" : "Radar OFF"}
          </button>

          <ProvenanceBadge status={radarEnv?.meta.status ?? "SAMPLE"} source="RainViewer + Open-Meteo" />
        </div>
      </div>

      {/* Atmospheric Layer & Palette Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-slate-400 mr-0.5">
            <Layers className="h-3 w-3 text-cyan-400" aria-hidden="true" />
          </span>
          {(["dark", "streets", "satellite"] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBaseStyle(b)}
              aria-pressed={baseStyle === b}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 capitalize transition",
                baseStyle === b
                  ? b === "streets"
                    ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                    : "border-blue-400/55 bg-blue-500/20 text-blue-100"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              )}
            >
              {b === "satellite" && <Satellite className="h-3 w-3" aria-hidden="true" />}
              {b === "streets" && <MapIcon className="h-3 w-3" aria-hidden="true" />}
              {b}
            </button>
          ))}
          <span className="text-slate-600 mx-0.5">|</span>
          <button
            type="button"
            onClick={() => setShowClouds((v) => !v)}
            aria-pressed={showClouds}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition",
              showClouds
                ? "border-slate-300/55 bg-white/12 text-white"
                : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
            )}
          >
            <Cloud className="h-3 w-3" aria-hidden="true" /> Clouds
          </button>
          <button
            type="button"
            onClick={() => setShowWind((v) => !v)}
            aria-pressed={showWind}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition",
              showWind
                ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
            )}
          >
            <Wind className="h-3 w-3" aria-hidden="true" /> Wind
          </button>
          <button
            type="button"
            onClick={() => setShowRainFx((v) => !v)}
            aria-pressed={showRainFx}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition",
              showRainFx
                ? "border-sky-400/55 bg-sky-500/15 text-sky-200"
                : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
            )}
          >
            <CloudRain className="h-3 w-3" aria-hidden="true" /> Rain FX
          </button>
          <button
            type="button"
            onClick={() => setShowSatPrecip((v) => !v)}
            aria-pressed={showSatPrecip}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition",
              showSatPrecip
                ? "border-emerald-400/55 bg-emerald-500/15 text-emerald-200"
                : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
            )}
          >
            <Satellite className="h-3 w-3" aria-hidden="true" /> Sat Precip
          </button>
        </div>

        <label className="flex items-center gap-2 text-slate-300">
          <span>Opacity {Math.round(opacity * 100)}%</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            aria-label="Radar overlay opacity"
            className="w-24 accent-cyan-400"
          />
        </label>
      </div>

      {/* Radar Palette Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500">Palette:</span>
          {SCHEMES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setScheme(s.id)}
              aria-pressed={scheme === s.id}
              className={cn(
                "rounded-md border px-2 py-0.5 transition",
                scheme === s.id
                  ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-slate-400">
          Wind: <span className="text-sky-300">Calm</span> · <span className="text-cyan-300">Breeze</span> ·{" "}
          <span className="text-yellow-300">Strong</span> · <span className="text-orange-300">Gale</span>
        </span>
      </div>

      {/* Map Viewport + Real-Data Atmospheric Motion Canvas */}
      <div className="relative overflow-hidden rounded-xl border border-white/[0.1]" style={{ height }}>
        <div
          ref={containerRef}
          className="h-full w-full"
          aria-label={`Live precipitation radar and atmospheric motion map around ${label}`}
        />

        <AtmosphericOverlay
          mapRef={mapRef}
          grid={gridEnv?.data ?? null}
          showClouds={showClouds}
          showWind={showWind}
          showRainFx={showRainFx}
          playing={playing}
          speedMultiplier={SPEEDS[speedIdx].mult}
          opacity={opacity}
        />

        {/* Intensity Legend & Live Zoom Readout */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-3.75rem)] flex-col gap-1.5">
          {(showRadar || showSatPrecip) && (
            <div className="w-fit rounded-lg border border-white/15 bg-[#030712]/80 px-2.5 py-1.5 backdrop-blur-md">
              <div className="h-1.5 w-28 rounded-full" style={{ background: activeScheme.legend }} />
              <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-300">
                <span>Light</span>
                <span>Mod</span>
                <span>Heavy</span>
              </div>
            </div>
          )}
          <div className="inline-flex max-w-full flex-wrap w-fit items-center gap-x-1.5 gap-y-0.5 rounded-md border border-white/12 bg-[#030712]/80 px-2 py-0.5 font-mono text-[10px] text-cyan-200 backdrop-blur-md">
            <span>Z{zoomLevel.toFixed(1)}</span>
            {precisionLabel && <span className="text-slate-300 truncate max-w-[160px]">· {precisionLabel}</span>}
            {zoomLevel > RAINVIEWER_MAX_NATIVE_ZOOM + 0.2 && showRadar && (
              <span className="text-slate-400">· Radar scaled</span>
            )}
          </div>
          {(baseStyle === "satellite" || baseStyle === "streets") && (
            <div className="max-w-full w-fit truncate rounded-md border border-white/10 bg-[#030712]/78 px-2 py-0.5 font-mono text-[9px] text-slate-300 backdrop-blur-sm">
              {baseStyle === "satellite"
                ? MAP_ATTRIBUTIONS.esriImageryWithRoads
                : MAP_ATTRIBUTIONS.esriStreets}
            </div>
          )}
        </div>

        {/* Video Timeline Controls */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:bottom-3 sm:left-3 sm:right-3 z-10 glass-panel rounded-xl px-2.5 py-2 sm:px-3 flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => stepFrame(-1)}
              aria-label="Previous radar frame"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 hover:border-cyan-400/50"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              aria-label={playing ? "Pause radar animation" : "Play radar animation"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-400 text-[#020814] hover:bg-cyan-300"
            >
              {playing ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => stepFrame(1)}
              aria-label="Next radar frame"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-slate-200 hover:border-cyan-400/50"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, frames.length - 1)}
            value={safeIdx}
            onChange={(e) => {
              setPlaying(false);
              setFrameIdx(Number(e.target.value));
            }}
            aria-label="Radar timestamp frame"
            className="flex-1 min-w-[100px] accent-cyan-400"
          />

          <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}
              title="Change animation playback speed"
              className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400/45"
            >
              {SPEEDS[speedIdx].label}
            </button>
            <span className="text-cyan-300 whitespace-nowrap">{timeLabel}</span>
            <span className="rounded bg-cyan-400/15 px-1.5 py-0.5 text-[10px] text-cyan-200 whitespace-nowrap">
              {relativeLabel || "Live"}
            </span>
          </div>
        </div>
      </div>

      <p className="text-[10px] font-mono text-slate-500">
        {frames.length} cross-faded 512px radar frames © RainViewer (over-zoomed past z=7) · Live clouds &amp; wind vectors © Open-Meteo · Sat precip © NASA GIBS IMERG · Base maps © Esri
      </p>
    </div>
  );
}

export function WeatherRadarMap(props: WeatherRadarMapProps) {
  return (
    <ErrorBoundary label="Weather Radar Map">
      <WeatherRadarInner {...props} />
    </ErrorBoundary>
  );
}
