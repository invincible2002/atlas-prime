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

export interface ChoroplethEntry {
  color: string;
  valueLabel: string;
  name: string;
  cca3: string;
}

export interface ChoroplethConfig {
  mode: "none" | "population" | "density" | "area" | "region";
  valuesByCcn3: Record<string, ChoroplethEntry>;
}

interface WorldMapProps {
  markers?: MapMarker[];
  center?: [number, number]; // [lng, lat]
  zoom?: number;
  height?: string;
  onSelectMarker?: (marker: MapMarker) => void;
  onSelectCountry?: (cca3: string) => void;
  choropleth?: ChoroplethConfig;
  className?: string;
  showOrbitTrack?: Array<[number, number]>;
  routeSegments?: Array<Array<[number, number]>>;
  zoomOnMarkerClick?: boolean;
  markerClickZoom?: number;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function WorldMapInner({
  markers = [],
  center = [10, 20],
  zoom = 1.35,
  height = "380px",
  onSelectMarker,
  onSelectCountry,
  choropleth,
  className = "",
  showOrbitTrack,
  routeSegments,
  zoomOnMarkerClick = false,
  markerClickZoom = 5.5,
}: WorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerObjsRef = useRef<maplibregl.Marker[]>([]);
  const worldGeoJsonRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const choroplethRef = useRef<ChoroplethConfig | undefined>(choropleth);
  const onSelectCountryRef = useRef<((cca3: string) => void) | undefined>(onSelectCountry);

  useEffect(() => {
    choroplethRef.current = choropleth;
    onSelectCountryRef.current = onSelectCountry;
  }, [choropleth, onSelectCountry]);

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
      maxZoom: 10,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const hoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });

    map.on("mousemove", "countries-fill", (e) => {
      const activeMode = choroplethRef.current?.mode ?? "none";
      if (activeMode === "none") {
        map.getCanvas().style.cursor = "";
        hoverPopup.remove();
        return;
      }
      const props = e.features?.[0]?.properties as
        | { atlasName?: string; atlasValue?: string; atlasCca3?: string; name?: string }
        | undefined;
      if (!props) return;
      const title = props.atlasName || props.name || "Territory";
      const val = props.atlasValue || "No data in current filter";
      map.getCanvas().style.cursor = props.atlasCca3 ? "pointer" : "";
      hoverPopup
        .setLngLat(e.lngLat)
        .setHTML(
          `<div style="min-width:140px"><div style="font-size:12px;font-weight:600;color:#f0f6ff">${escapeHtml(title)}</div><div style="font-size:11px;color:#67e8f9;margin-top:2px;font-family:monospace">${escapeHtml(val)}</div></div>`
        )
        .addTo(map);
    });

    map.on("mouseleave", "countries-fill", () => {
      map.getCanvas().style.cursor = "";
      hoverPopup.remove();
    });

    map.on("click", "countries-fill", (e) => {
      if ((choroplethRef.current?.mode ?? "none") === "none") return;
      const cca3 = e.features?.[0]?.properties?.atlasCca3;
      if (typeof cca3 === "string" && cca3.length > 0) {
        onSelectCountryRef.current?.(cca3);
      }
    });

    mapRef.current = map;

    return () => {
      hoverPopup.remove();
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
      el.style.width = "13px";
      el.style.height = "13px";
      el.style.borderRadius = "9999px";
      el.style.border = "2px solid #03060d";
      el.style.backgroundColor = m.color ?? "#22d3ee";
      el.style.boxShadow = `0 0 12px ${m.color ?? "#22d3ee"}`;
      el.style.cursor = "pointer";

      const popupHtml = `
        <div style="min-width:165px">
          <div style="font-size:12px;font-weight:700;color:#f0f6ff;line-height:1.3">${escapeHtml(m.label)}</div>
          ${m.sublabel ? `<div style="font-size:11px;color:#94a9c9;margin-top:3px">${escapeHtml(m.sublabel)}</div>` : ""}
          <div style="font-size:10px;color:#67e8f9;margin-top:4px;font-family:monospace">${m.lat.toFixed(3)}°, ${m.lng.toFixed(3)}°</div>
        </div>
      `;

      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setHTML(popupHtml);

      el.addEventListener("click", () => {
        if (zoomOnMarkerClick) {
          map.flyTo({
            center: [m.lng, m.lat],
            zoom: Math.max(map.getZoom(), markerClickZoom),
            duration: 850,
          });
        }
        onSelectMarker?.(m);
      });

      const markerObj = new maplibregl.Marker({ element: el })
        .setLngLat([m.lng, m.lat])
        .setPopup(popup)
        .addTo(map);
      markerObjsRef.current.push(markerObj);
    });
  }, [markers, onSelectMarker, zoomOnMarkerClick, markerClickZoom]);

  const centerLng = center[0];
  const centerLat = center[1];
  const hasMountedCameraRef = useRef(false);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasMountedCameraRef.current) {
      hasMountedCameraRef.current = true;
      return;
    }
    map.flyTo({ center: [centerLng, centerLat], zoom, duration: 750 });
  }, [centerLng, centerLat, zoom]);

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

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateRoute = () => {
      const coords = (routeSegments ?? []).filter((seg) => seg.length >= 2);
      const geojson: GeoJSON.Feature<GeoJSON.MultiLineString> = {
        type: "Feature",
        properties: {},
        geometry: {
          type: "MultiLineString",
          coordinates: coords,
        },
      };
      const existing = map.getSource("route-arc") as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
      } else if (coords.length > 0) {
        map.addSource("route-arc", { type: "geojson", data: geojson });
        map.addLayer({
          id: "route-arc-glow",
          type: "line",
          source: "route-arc",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#38bdf8",
            "line-width": 7,
            "line-opacity": 0.22,
            "line-blur": 4,
          },
        });
        map.addLayer({
          id: "route-arc-line",
          type: "line",
          source: "route-arc",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": "#22d3ee",
            "line-width": 2.2,
            "line-dasharray": [2.5, 1.5],
            "line-opacity": 0.92,
          },
        });
      }
    };

    if (map.isStyleLoaded()) {
      updateRoute();
    } else {
      map.once("load", updateRoute);
    }
  }, [routeSegments]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let cancelled = false;

    const applyChoropleth = async () => {
      const source = map.getSource("countries") as maplibregl.GeoJSONSource | undefined;
      if (!source) return;

      const mode = choropleth?.mode ?? "none";
      if (!worldGeoJsonRef.current) {
        try {
          const res = await fetch("/data/world-110m.json");
          if (!res.ok) return;
          worldGeoJsonRef.current = (await res.json()) as GeoJSON.FeatureCollection;
        } catch {
          return;
        }
      }
      if (cancelled || !mapRef.current) return;

      const base = worldGeoJsonRef.current;
      const mapValues = choropleth?.valuesByCcn3 ?? {};

      const enriched: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: base.features.map((f) => {
          const rawId = f.id !== undefined && f.id !== null ? String(f.id).padStart(3, "0") : "";
          const entry = mode !== "none" && rawId ? mapValues[rawId] : undefined;
          const baseProps = (f.properties ?? {}) as Record<string, unknown>;
          return {
            ...f,
            properties: {
              ...baseProps,
              atlasColor: entry ? entry.color : mode === "none" ? "#0d1f3c" : "#0b1629",
              atlasName: entry ? entry.name : String(baseProps.name ?? ""),
              atlasValue: entry ? entry.valueLabel : "",
              atlasCca3: entry ? entry.cca3 : "",
            },
          };
        }),
      };

      const targetSource = mapRef.current.getSource("countries") as maplibregl.GeoJSONSource | undefined;
      targetSource?.setData(enriched);

      if (mapRef.current.getLayer("countries-fill")) {
        mapRef.current.setPaintProperty(
          "countries-fill",
          "fill-color",
          mode === "none" ? "#0d1f3c" : ["coalesce", ["get", "atlasColor"], "#0b1629"]
        );
        mapRef.current.setPaintProperty("countries-fill", "fill-opacity", mode === "none" ? 0.92 : 0.88);
      }
      if (mapRef.current.getLayer("countries-border")) {
        mapRef.current.setPaintProperty("countries-border", "line-opacity", mode === "none" ? 0.26 : 0.38);
      }
    };

    if (map.getSource("countries")) {
      void applyChoropleth();
    } else {
      map.once("load", () => {
        void applyChoropleth();
      });
    }

    return () => {
      cancelled = true;
    };
  }, [choropleth]);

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
