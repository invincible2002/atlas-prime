"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, Radio } from "lucide-react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import type { ApiEnvelope, RadarMeta } from "@/types";

interface WeatherRadarMapProps {
  lat: number;
  lng: number;
  label: string;
  height?: string;
}

function WeatherRadarInner({ lat, lng, label, height = "340px" }: WeatherRadarMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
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
  const currentFrame = frames.length > 0 ? frames[frameIdx % frames.length] : null;

  useEffect(() => {
    if (!playing || frames.length <= 1 || !showRadar) return;
    const id = setInterval(() => {
      setFrameIdx((i) => (i + 1) % frames.length);
    }, 850);
    return () => clearInterval(id);
  }, [playing, frames.length, showRadar]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          base: {
            type: "raster",
            tiles: ["https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
          },
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#040914" } },
          { id: "base-layer", type: "raster", source: "base" },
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
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ center: [lng, lat], duration: 700 });

    markerRef.current?.remove();
    const el = document.createElement("div");
    el.style.width = "14px";
    el.style.height = "14px";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#22d3ee";
    el.style.border = "2px solid #020814";
    el.style.boxShadow = "0 0 12px #22d3ee";
    markerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([lng, lat])
      .setPopup(new maplibregl.Popup({ offset: 14, closeButton: false }).setText(label))
      .addTo(map);
  }, [lat, lng, label]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyLayer = () => {
      if (map.getLayer("radar-overlay")) map.removeLayer("radar-overlay");
      if (map.getSource("radar-src")) map.removeSource("radar-src");
      if (!showRadar || !currentFrame) return;

      const tileUrl = `${host}${currentFrame.path}/256/{z}/{x}/{y}/2/1_1.png`;
      map.addSource("radar-src", {
        type: "raster",
        tiles: [tileUrl],
        tileSize: 256,
        maxzoom: 12,
      });
      map.addLayer({
        id: "radar-overlay",
        type: "raster",
        source: "radar-src",
        paint: { "raster-opacity": 0.65 },
      });
    };

    if (map.isStyleLoaded()) applyLayer();
    else map.once("load", applyLayer);
  }, [host, currentFrame, showRadar]);

  const timeLabel = currentFrame
    ? new Date(currentFrame.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Live Precipitation Radar</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRadar((v) => !v)}
            aria-pressed={showRadar}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono transition ${
              showRadar
                ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                : "border-white/15 bg-white/[0.04] text-slate-400"
            }`}
          >
            {showRadar ? "Radar ON" : "Radar OFF"}
          </button>
          <ProvenanceBadge status={radarEnv?.meta.status ?? "SAMPLE"} source="RainViewer" />
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-white/[0.1]" style={{ height }}>
        <div ref={containerRef} className="h-full w-full" aria-label={`Live precipitation radar map around ${label}`} />

        {frames.length > 0 && showRadar && (
          <div className="absolute bottom-3 left-3 right-3 z-10 glass-panel rounded-xl px-3 py-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              aria-label={playing ? "Pause radar animation" : "Play radar animation"}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-400 text-[#020814] hover:bg-cyan-300"
            >
              {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              value={frameIdx % frames.length}
              onChange={(e) => {
                setPlaying(false);
                setFrameIdx(Number(e.target.value));
              }}
              aria-label="Radar timestamp frame"
              className="flex-1 accent-cyan-400"
            />
            <span className="font-mono text-[11px] text-cyan-300 whitespace-nowrap">{timeLabel}</span>
          </div>
        )}
      </div>
      <p className="text-[10px] font-mono text-slate-500">
        Precipitation radar tiles © RainViewer · Base map © OpenStreetMap © CARTO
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
