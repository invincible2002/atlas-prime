"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Globe2,
  Layers,
  MapPin,
  Pause,
  Play,
  Radio,
} from "lucide-react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, GlobalHubWeather, RadarMeta } from "@/types";

interface WeatherRadarMapProps {
  lat: number;
  lng: number;
  label: string;
  height?: string;
  unit?: "C" | "F";
  hubs?: GlobalHubWeather[];
  onSelectHub?: (hub: GlobalHubWeather) => void;
}

type RadarScheme = 2 | 4 | 6;
type BaseStyle = "dark" | "satellite";
type SpeedPreset = { label: string; ms: number };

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
  { label: "0.5×", ms: 1300 },
  { label: "1×", ms: 850 },
  { label: "2×", ms: 420 },
];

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
  height = "400px",
  unit = "C",
  hubs = [],
  onSelectHub,
}: WeatherRadarMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const hubMarkersRef = useRef<maplibregl.Marker[]>([]);

  const [viewMode, setViewMode] = useState<"local" | "global">("local");
  const [baseStyle, setBaseStyle] = useState<BaseStyle>("dark");
  const [scheme, setScheme] = useState<RadarScheme>(2);
  const [opacity, setOpacity] = useState(0.68);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [showRadar, setShowRadar] = useState(true);

  const { data: radarEnv } = useQuery<ApiEnvelope<RadarMeta | null>>({
    queryKey: ["rainviewer-radar"],
    queryFn: async () => (await fetch("/api/radar")).json(),
    staleTime: 3 * 60_000,
    refetchInterval: 5 * 60_000,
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
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 16,
          },
          "dark-labels": {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 16,
          },
          "base-sat": {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 18,
          },
          "sat-labels": {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 18,
          },
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#040914" } },
          { id: "base-dark-layer", type: "raster", source: "base-dark" },
          {
            id: "base-sat-layer",
            type: "raster",
            source: "base-sat",
            layout: { visibility: "none" },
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
      zoom: 5,
      minZoom: 1,
      maxZoom: 12,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    return () => {
      hubMarkersRef.current.forEach((m) => m.remove());
      hubMarkersRef.current = [];
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap visibility reliably even while raster tiles are still loading
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const syncBase = () => {
      if (!map.getLayer("base-dark-layer") || !map.getLayer("base-sat-layer")) return;
      map.setLayoutProperty("base-dark-layer", "visibility", baseStyle === "dark" ? "visible" : "none");
      map.setLayoutProperty("dark-labels-layer", "visibility", baseStyle === "dark" ? "visible" : "none");
      map.setLayoutProperty("base-sat-layer", "visibility", baseStyle === "satellite" ? "visible" : "none");
      map.setLayoutProperty("sat-labels-layer", "visibility", baseStyle === "satellite" ? "visible" : "none");
    };
    syncBase();
    map.once("load", syncBase);
    return () => {
      map.off("load", syncBase);
    };
  }, [baseStyle]);

  // Move camera between Local Station and Global Overview
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (viewMode === "global") {
      map.easeTo({ center: [22, 16], zoom: 1.4, duration: 750 });
    } else {
      map.easeTo({ center: [lng, lat], zoom: 5, duration: 750 });
    }
  }, [viewMode, lat, lng]);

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

  // Apply precipitation radar tiles underneath label layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyLayer = () => {
      if (!map.getLayer("base-dark-layer")) return;
      if (map.getLayer("radar-overlay")) map.removeLayer("radar-overlay");
      if (map.getSource("radar-src")) map.removeSource("radar-src");
      if (!showRadar || !currentFrame) return;

      const tileUrl = `${host}${currentFrame.path}/256/{z}/{x}/{y}/${scheme}/1_1.png`;
      map.addSource("radar-src", {
        type: "raster",
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: 12,
      });
      const beforeId = map.getLayer("dark-labels-layer") ? "dark-labels-layer" : undefined;
      map.addLayer(
        {
          id: "radar-overlay",
          type: "raster",
          source: "radar-src",
          paint: { "raster-opacity": opacity },
        },
        beforeId
      );
    };

    applyLayer();
    map.once("load", applyLayer);
    return () => {
      map.off("load", applyLayer);
    };
    // opacity handled in dedicated effect below so slider never reloads tiles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, currentFrame, showRadar, scheme]);

  // Smooth opacity updates without recreating radar tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer("radar-overlay")) return;
    map.setPaintProperty("radar-overlay", "raster-opacity", opacity);
  }, [opacity]);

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
            {viewMode === "global" ? "Global Live Radar & Hub Overlay" : "Live Precipitation Radar"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Mode Switch */}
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

          <ProvenanceBadge status={radarEnv?.meta.status ?? "SAMPLE"} source="RainViewer" />
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-slate-400 mr-0.5">
            <Layers className="h-3 w-3 text-cyan-400" aria-hidden="true" />
          </span>
          {(["dark", "satellite"] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBaseStyle(b)}
              aria-pressed={baseStyle === b}
              className={cn(
                "rounded-md border px-2 py-0.5 capitalize transition",
                baseStyle === b
                  ? "border-blue-400/55 bg-blue-500/15 text-blue-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              )}
            >
              {b}
            </button>
          ))}
          <span className="text-slate-600 mx-1">|</span>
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

        <label className="flex items-center gap-2 text-slate-400">
          <span>Opacity {Math.round(opacity * 100)}%</span>
          <input
            type="range"
            min={0.2}
            max={0.95}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            aria-label="Radar overlay opacity"
            className="w-20 accent-cyan-400"
          />
        </label>
      </div>

      {/* Map Viewport */}
      <div className="relative overflow-hidden rounded-xl border border-white/[0.1]" style={{ height }}>
        <div
          ref={containerRef}
          className="h-full w-full"
          aria-label={`Live precipitation radar map around ${label}`}
        />

        {/* Intensity Legend */}
        {showRadar && (
          <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg border border-white/15 bg-[#030712]/80 px-2.5 py-1.5 backdrop-blur-md">
            <div
              className="h-1.5 w-28 rounded-full"
              style={{ background: activeScheme.legend }}
            />
            <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-300">
              <span>Light</span>
              <span>Mod</span>
              <span>Heavy</span>
            </div>
          </div>
        )}

        {/* Timeline Controls */}
        {frames.length > 0 && showRadar && (
          <div className="absolute bottom-3 left-3 right-3 z-10 glass-panel rounded-xl px-3 py-2 flex flex-wrap sm:flex-nowrap items-center gap-2.5">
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
                title="Change playback speed"
                className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-200 hover:border-cyan-400/45"
              >
                {SPEEDS[speedIdx].label}
              </button>
              <span className="text-cyan-300 whitespace-nowrap">{timeLabel}</span>
              <span className="rounded bg-cyan-400/15 px-1.5 py-0.5 text-[10px] text-cyan-200 whitespace-nowrap">
                {relativeLabel}
              </span>
            </div>
          </div>
        )}
      </div>

      <p className="text-[10px] font-mono text-slate-500">
        {frames.length} live precipitation radar frames © RainViewer · Base maps © Esri, HERE, Garmin, Earthstar Geographics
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
