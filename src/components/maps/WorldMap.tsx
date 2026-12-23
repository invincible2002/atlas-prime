"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  color?: string;
  href?: string;
}

interface WorldMapProps {
  markers?: MapMarker[];
  center?: [number, number]; // [lng, lat]
  zoom?: number;
  height?: string;
  onSelectMarker?: (marker: MapMarker) => void;
  className?: string;
  showOrbitTrack?: Array<[number, number]>;
}

function WorldMapInner({
  markers = [],
  center = [10, 20],
  zoom = 1.35,
  height = "380px",
  onSelectMarker,
  className = "",
  showOrbitTrack,
}: WorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerObjsRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          countries: {
            type: "geojson",
            data: "/data/world-110m.json",
          },
        },
        layers: [
          {
            id: "background",
            type: "background",
            paint: { "background-color": "#040914" },
          },
          {
            id: "countries-fill",
            type: "fill",
            source: "countries",
            paint: {
              "fill-color": "#0d1f3c",
              "fill-opacity": 0.92,
            },
          },
          {
            id: "countries-border",
            type: "line",
            source: "countries",
            paint: {
              "line-color": "#22d3ee",
              "line-opacity": 0.26,
              "line-width": 0.85,
            },
          },
        ],
      },
      center,
      zoom,
      minZoom: 1,
      maxZoom: 8,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    return () => {
      markerObjsRef.current.forEach((m) => m.remove());
      markerObjsRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markerObjsRef.current.forEach((m) => m.remove());
    markerObjsRef.current = [];

    markers.forEach((m) => {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) return;
      const el = document.createElement("button");
      el.type = "button";
      el.setAttribute("aria-label", m.label);
      el.style.width = "12px";
      el.style.height = "12px";
      el.style.borderRadius = "9999px";
      el.style.border = "2px solid #03060d";
      el.style.backgroundColor = m.color ?? "#22d3ee";
      el.style.boxShadow = `0 0 12px ${m.color ?? "#22d3ee"}`;
      el.style.cursor = "pointer";

      const popupHtml = `
        <div style="min-width:140px">
          <div style="font-size:12px;font-weight:600;color:#f0f6ff">${m.label.replace(/</g, "&lt;")}</div>
          ${m.sublabel ? `<div style="font-size:11px;color:#94a9c9;margin-top:2px">${m.sublabel.replace(/</g, "&lt;")}</div>` : ""}
        </div>
      `;

      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setHTML(popupHtml);

      el.addEventListener("click", () => {
        onSelectMarker?.(m);
      });

      const markerObj = new maplibregl.Marker({ element: el })
        .setLngLat([m.lng, m.lat])
        .setPopup(popup)
        .addTo(map);
      markerObjsRef.current.push(markerObj);
    });
  }, [markers, onSelectMarker]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ center, zoom, duration: 700 });
  }, [center, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showOrbitTrack || showOrbitTrack.length < 2) return;

    const addTrack = () => {
      const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: showOrbitTrack,
        },
      };
      const existing = map.getSource("orbit-track") as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
      } else {
        map.addSource("orbit-track", { type: "geojson", data: geojson });
        map.addLayer({
          id: "orbit-track-line",
          type: "line",
          source: "orbit-track",
          paint: {
            "line-color": "#22d3ee",
            "line-width": 2,
            "line-dasharray": [2, 2],
            "line-opacity": 0.75,
          },
        });
      }
    };

    if (map.isStyleLoaded()) {
      addTrack();
    } else {
      map.once("load", addTrack);
    }
  }, [showOrbitTrack]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={`w-full overflow-hidden rounded-xl border border-white/[0.1] bg-[#040914] ${className}`}
      role="region"
      aria-label="Interactive world map"
    />
  );
}

export function WorldMap(props: WorldMapProps) {
  return (
    <ErrorBoundary label="Interactive Map Renderer">
      <WorldMapInner {...props} />
    </ErrorBoundary>
  );
}
