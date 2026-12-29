"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { Layers, ExternalLink, Compass, Crosshair } from "lucide-react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { MAP_ATTRIBUTIONS, MAP_TILE_SOURCES } from "@/lib/maps/config";
import { useMapsMeta } from "@/lib/maps/useMapsMeta";
import { cn } from "@/lib/utilities/cn";
import type { LocationResult } from "@/types";

export type BasemapLayerId =
  | "hybrid"
  | "satellite"
  | "streets"
  | "dark"
  | "terrain"
  | "vector3d"
  | "vectorDark";

const BASEMAPS: Array<{
  id: BasemapLayerId;
  label: string;
  attribution: string;
}> = [
  { id: "hybrid", label: "Satellite + Labels", attribution: MAP_ATTRIBUTIONS.esriImageryWithRoads },
  { id: "satellite", label: "Satellite", attribution: MAP_ATTRIBUTIONS.esriImagery },
  { id: "streets", label: "Streets & Buildings", attribution: MAP_ATTRIBUTIONS.osmRaster },
  { id: "dark", label: "Dark Ops", attribution: MAP_ATTRIBUTIONS.esriDark },
  { id: "terrain", label: "Terrain", attribution: MAP_ATTRIBUTIONS.openTopo },
  { id: "vector3d", label: "2026 Vector (3D)", attribution: MAP_ATTRIBUTIONS.openFreeMapVector },
  { id: "vectorDark", label: "2026 Vector Dark", attribution: MAP_ATTRIBUTIONS.openFreeMapVector },
];

function createCircleGeoJSON(lat: number, lng: number, radiusMeters: number, steps = 64): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: Array<[number, number]> = [];
  const earthRadius = 6378137;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (radiusMeters / earthRadius) * Math.sin(angle) * (180 / Math.PI);
    const dLng =
      ((radiusMeters / earthRadius) * Math.cos(angle) * (180 / Math.PI)) /
      Math.max(0.01, Math.cos(latRad));
    coords.push([lng + dLng, lat + dLat]);
  }
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [coords],
    },
  };
}

function getZoomForPrecision(location: LocationResult): number {
  switch (location.precision) {
    case "COORDINATES":
    case "EXACT_ADDRESS":
      return 17.4;
    case "LANDMARK_BUILDING":
      return 16.5;
    case "STREET_ROAD":
      return 16.0;
    case "LOCALITY_NEIGHBOURHOOD":
      return 14.8;
    case "VILLAGE_CENTROID":
      return 14.2;
    case "POSTAL_CODE":
      return 13.0;
    case "ADMINISTRATIVE":
      return location.type === "country" ? 4.8 : location.type === "state" ? 6.8 : 9.8;
    default:
      return 11.5;
  }
}

function buildStyle(layer: BasemapLayerId): maplibregl.StyleSpecification | string {
  if (layer === "vector3d") return MAP_TILE_SOURCES.openFreeMapStyles.liberty;
  if (layer === "vectorDark") return MAP_TILE_SOURCES.openFreeMapStyles.fiord;

  const sources: maplibregl.StyleSpecification["sources"] = {
    esri_imagery: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.esriImagery],
      tileSize: 256,
      maxzoom: 19,
    },
    esri_transport: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.esriTransportation],
      tileSize: 256,
      maxzoom: 19,
    },
    esri_labels: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.esriBoundariesLabels],
      tileSize: 256,
      maxzoom: 19,
    },
    osm_streets: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.osmRaster],
      tileSize: 256,
      maxzoom: 19,
    },
    esri_dark: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.esriDarkBase],
      tileSize: 256,
      maxzoom: 16,
    },
    esri_dark_labels: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.esriDarkLabels],
      tileSize: 256,
      maxzoom: 16,
    },
    opentopo: {
      type: "raster",
      tiles: [MAP_TILE_SOURCES.openTopo],
      tileSize: 256,
      maxzoom: 17,
    },
  };

  const layers: maplibregl.LayerSpecification[] = [
    { id: "bg", type: "background", paint: { "background-color": "#040914" } },
  ];

  if (layer === "satellite") {
    layers.push({ id: "base-imagery", type: "raster", source: "esri_imagery" });
  } else if (layer === "hybrid") {
    layers.push(
      { id: "base-imagery", type: "raster", source: "esri_imagery" },
      {
        id: "overlay-transport",
        type: "raster",
        source: "esri_transport",
        minzoom: 9,
        paint: { "raster-opacity": 0.78 },
      },
      { id: "overlay-labels", type: "raster", source: "esri_labels", paint: { "raster-opacity": 0.9 } }
    );
  } else if (layer === "streets") {
    layers.push({ id: "base-osm", type: "raster", source: "osm_streets" });
  } else if (layer === "terrain") {
    layers.push({ id: "base-topo", type: "raster", source: "opentopo" });
  } else {
    layers.push(
      { id: "base-dark", type: "raster", source: "esri_dark" },
      { id: "overlay-dark-labels", type: "raster", source: "esri_dark_labels", paint: { "raster-opacity": 0.92 } }
    );
  }

  return {
    version: 8,
    sources,
    layers,
  };
}

interface DetailedMapProps {
  location: LocationResult;
  onReverseClick?: (lat: number, lng: number) => void;
  height?: string;
  className?: string;
}

function DetailedMapInner({
  location,
  onReverseClick,
  height = "100%",
  className,
}: DetailedMapProps) {
  const mapsMeta = useMapsMeta();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const hasMountedStyleRef = useRef(false);
  const onReverseRef = useRef(onReverseClick);
  const [basemap, setBasemap] = useState<BasemapLayerId>("hybrid");
  const [zoomReadout, setZoomReadout] = useState<number>(14);
  const [styleReady, setStyleReady] = useState(0);

  useEffect(() => {
    onReverseRef.current = onReverseClick;
  }, [onReverseClick]);

  const activeBasemapMeta = useMemo(
    () => BASEMAPS.find((b) => b.id === basemap) ?? BASEMAPS[0],
    [basemap]
  );

  // Initialize map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(basemap),
      center: [location.lng, location.lat],
      zoom: Math.max(3, getZoomForPrecision(location) - 4),
      maxZoom: 19,
      minZoom: 1,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-left");

    map.on("zoom", () => setZoomReadout(Number(map.getZoom().toFixed(1))));
    map.on("click", (e) => {
      onReverseRef.current?.(e.lngLat.lat, e.lngLat.lng);
    });
    map.on("style.load", () => {
      setStyleReady((v) => v + 1);
    });

    mapRef.current = map;

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap style cleanly without double-loading on mount
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasMountedStyleRef.current) {
      hasMountedStyleRef.current = true;
      return;
    }
    map.setStyle(buildStyle(basemap));
    if (basemap === "vector3d" && map.getZoom() >= 14) {
      map.easeTo({ pitch: 42, duration: 500 });
    } else if (basemap !== "vector3d" && map.getPitch() > 0) {
      map.easeTo({ pitch: 0, duration: 400 });
    }
  }, [basemap]);

  // Fly to selected location & draw marker + uncertainty radius circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const targetZoom = getZoomForPrecision(location);
    map.flyTo({
      center: [location.lng, location.lat],
      zoom: targetZoom,
      speed: 1.35,
      curve: 1.45,
      essential: true,
    });

    markerRef.current?.remove();
    const el = document.createElement("div");
    el.style.width = "20px";
    el.style.height = "20px";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#22d3ee";
    el.style.border = "3px solid #020814";
    el.style.boxShadow = "0 0 0 6px rgba(34,211,238,0.28), 0 0 18px rgba(34,211,238,0.9)";

    const popup = new maplibregl.Popup({ offset: 16, closeButton: false }).setHTML(`
      <div style="min-width:170px;font-size:12px">
        <div style="font-weight:700;color:#fff">${location.name.replace(/</g, "&lt;")}</div>
        <div style="font-size:10px;color:#22d3ee;margin-top:2px">${location.precisionLabel.replace(/</g, "&lt;")}</div>
        <div style="font-size:10px;color:#94a9c9;margin-top:2px">${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}</div>
      </div>
    `);

    markerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([location.lng, location.lat])
      .setPopup(popup)
      .addTo(map);
  }, [location]);

  // Draw uncertainty circle whenever style reloads or location changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const circleData = createCircleGeoJSON(
      location.lat,
      location.lng,
      Math.max(15, location.uncertaintyRadiusMeters)
    );

    const existing = map.getSource("precision-radius") as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(circleData);
    } else {
      map.addSource("precision-radius", { type: "geojson", data: circleData });
      map.addLayer({
        id: "precision-radius-fill",
        type: "fill",
        source: "precision-radius",
        paint: {
          "fill-color": "#22d3ee",
          "fill-opacity": 0.14,
        },
      });
      map.addLayer({
        id: "precision-radius-outline",
        type: "line",
        source: "precision-radius",
        paint: {
          "line-color": "#22d3ee",
          "line-width": 1.6,
          "line-dasharray": [3, 2],
          "line-opacity": 0.85,
        },
      });
    }
  }, [location, styleReady]);

  const streetViewUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${location.lat},${location.lng}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=18/${location.lat}/${location.lng}`;

  return (
    <div className={cn("relative w-full h-full overflow-hidden bg-[#040914]", className)} style={{ height }}>
      <div ref={containerRef} className="h-full w-full" aria-label={`Detailed street and satellite map centered on ${location.name}`} />

      {/* Top-left layer switcher */}
      <div className="absolute top-2.5 left-2.5 z-20 flex flex-col gap-1.5 max-w-[calc(100%-3.75rem)] sm:top-3 sm:left-3 sm:gap-2 sm:max-w-[calc(100%-4.5rem)]">
        <div className="glass-panel rounded-xl p-1 flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap sm:p-1.5 items-center gap-1">
          <span className="shrink-0 px-2 text-[10px] font-mono uppercase tracking-wider text-cyan-400 inline-flex items-center gap-1">
            <Layers className="h-3 w-3" aria-hidden="true" />
            Map
          </span>
          {BASEMAPS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBasemap(b.id)}
              aria-pressed={basemap === b.id}
              className={cn(
                "shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition whitespace-nowrap",
                basemap === b.id
                  ? "bg-cyan-400 text-[#020814] font-semibold"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              )}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="shrink-0 rounded-lg border border-white/12 bg-[#040914]/85 px-2.5 py-1 text-[10px] font-mono text-slate-300 backdrop-blur-md inline-flex items-center gap-1.5 whitespace-nowrap">
            <Compass className="h-3 w-3 text-cyan-400" aria-hidden="true" />
            Zoom {zoomReadout.toFixed(1)}x · ±{location.uncertaintyRadiusMeters >= 1000 ? `${(location.uncertaintyRadiusMeters / 1000).toFixed(1)} km` : `${location.uncertaintyRadiusMeters} m`}
          </span>
          <a
            href={streetViewUrl}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-lg border border-cyan-400/35 bg-[#040914]/85 px-2.5 py-1 text-[10px] font-mono text-cyan-300 hover:bg-cyan-500/15 backdrop-blur-md inline-flex items-center gap-1 whitespace-nowrap"
            title="Opens Google Street View if panorama coverage exists at this location"
          >
            Street View <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
          <a
            href={osmUrl}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-lg border border-white/15 bg-[#040914]/85 px-2.5 py-1 text-[10px] font-mono text-slate-300 hover:text-white backdrop-blur-md inline-flex items-center gap-1 whitespace-nowrap"
          >
            OSM <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Bottom-right attribution & click hint */}
      <div className="absolute bottom-2 right-2 z-20 flex max-w-[calc(100%-7.5rem)] flex-col items-end gap-1 pointer-events-none">
        {onReverseClick && (
          <span className="hidden sm:inline-flex rounded-md bg-[#040914]/80 border border-white/10 px-2 py-0.5 text-[10px] font-mono text-cyan-300 items-center gap-1">
            <Crosshair className="h-2.5 w-2.5" aria-hidden="true" />
            Click map to inspect exact coordinates
          </span>
        )}
        <span className="max-w-full truncate rounded bg-[#040914]/80 px-2 py-0.5 text-[9px] text-slate-400 font-mono text-right">
          {activeBasemapMeta.attribution}
          {(basemap === "vector3d" || basemap === "vectorDark") && mapsMeta?.osmVectorSnapshot
            ? ` · Snapshot ${mapsMeta.osmVectorSnapshot}`
            : ""}
        </span>
      </div>
    </div>
  );
}

export function DetailedMap(props: DetailedMapProps) {
  return (
    <ErrorBoundary label="Detailed Street & Satellite Map">
      <DetailedMapInner {...props} />
    </ErrorBoundary>
  );
}
