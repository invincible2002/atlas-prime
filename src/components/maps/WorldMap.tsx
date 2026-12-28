"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { Globe2, Satellite } from "lucide-react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { getIssFootprintSegments, getSolarTerminatorGeoJSON } from "@/lib/utilities/orbital";
import { cn } from "@/lib/utilities/cn";

export type WorldMapStyle = "atlas" | "satellite";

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
  defaultBaseStyle?: WorldMapStyle;
  showTectonicPlates?: boolean;
  showTerminator?: boolean;
  issFootprint?: { lat: number; lng: number; altitudeKm: number } | null;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function syncMapBaseAndChoropleth(
  map: maplibregl.Map,
  style: WorldMapStyle,
  mode: ChoroplethConfig["mode"]
) {
  const isSat = style === "satellite";
  if (map.getLayer("sat-imagery-layer")) {
    map.setLayoutProperty("sat-imagery-layer", "visibility", isSat ? "visible" : "none");
  }
  if (map.getLayer("sat-labels-layer")) {
    map.setLayoutProperty("sat-labels-layer", "visibility", isSat ? "visible" : "none");
  }
  if (map.getLayer("countries-fill")) {
    map.setPaintProperty(
      "countries-fill",
      "fill-color",
      mode === "none" ? "#0d1f3c" : ["coalesce", ["get", "atlasColor"], "#0b1629"]
    );
    map.setPaintProperty(
      "countries-fill",
      "fill-opacity",
      isSat ? (mode === "none" ? 0 : 0.48) : mode === "none" ? 0.92 : 0.88
    );
  }
  if (map.getLayer("countries-border")) {
    map.setPaintProperty(
      "countries-border",
      "line-opacity",
      isSat ? (mode === "none" ? 0.45 : 0.62) : mode === "none" ? 0.26 : 0.38
    );
  }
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
  defaultBaseStyle,
  showTectonicPlates = false,
  showTerminator = false,
  issFootprint = null,
}: WorldMapProps) {
  const { prefs, hydrated } = usePreferences();
  const initialPrefStyle = defaultBaseStyle ?? prefs.defaultMapStyle;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerObjsRef = useRef<maplibregl.Marker[]>([]);
  const worldGeoJsonRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const choroplethRef = useRef<ChoroplethConfig | undefined>(choropleth);
  const onSelectCountryRef = useRef<((cca3: string) => void) | undefined>(onSelectCountry);
  const [baseStyle, setBaseStyle] = useState<WorldMapStyle>(initialPrefStyle);
  const [hasUserToggledStyle, setHasUserToggledStyle] = useState(false);
  const baseStyleRef = useRef<WorldMapStyle>(initialPrefStyle);
  const [appliedPrefHydrated, setAppliedPrefHydrated] = useState(false);
  if (hydrated && !appliedPrefHydrated) {
    setAppliedPrefHydrated(true);
    if (!defaultBaseStyle && !hasUserToggledStyle && prefs.defaultMapStyle !== baseStyle) {
      setBaseStyle(prefs.defaultMapStyle);
    }
  }

  useEffect(() => {
    choroplethRef.current = choropleth;
    onSelectCountryRef.current = onSelectCountry;
  }, [choropleth, onSelectCountry]);

  useEffect(() => {
    baseStyleRef.current = baseStyle;
  }, [baseStyle]);

  const applyCurrentStyle = useCallback((map: maplibregl.Map) => {
    syncMapBaseAndChoropleth(map, baseStyleRef.current, choroplethRef.current?.mode ?? "none");
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const isInitialSat = defaultBaseStyle === "satellite";
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          sat_imagery: {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 19,
          },
          sat_labels: {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 19,
          },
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
            id: "sat-imagery-layer",
            type: "raster",
            source: "sat_imagery",
            layout: { visibility: isInitialSat ? "visible" : "none" },
          },
          {
            id: "countries-fill",
            type: "fill",
            source: "countries",
            paint: {
              "fill-color": "#0d1f3c",
              "fill-opacity": isInitialSat ? 0 : 0.92,
            },
          },
          {
            id: "countries-border",
            type: "line",
            source: "countries",
            paint: {
              "line-color": "#22d3ee",
              "line-opacity": isInitialSat ? 0.45 : 0.26,
              "line-width": 0.85,
            },
          },
          {
            id: "sat-labels-layer",
            type: "raster",
            source: "sat_labels",
            layout: { visibility: isInitialSat ? "visible" : "none" },
            paint: { "raster-opacity": 0.9 },
          },
        ],
      },
      center,
      zoom,
      minZoom: 1,
      maxZoom: 14,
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

      applyCurrentStyle(mapRef.current);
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
  }, [choropleth, applyCurrentStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
      syncMapBaseAndChoropleth(map, baseStyle, choroplethRef.current?.mode ?? "none");
    };
    sync();
    if (!map.isStyleLoaded()) {
      map.once("load", sync);
    }
    return () => {
      map.off("load", sync);
    };
  }, [baseStyle]);

  // Tectonic Plate Boundaries (PB2002 GeoJSON)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const applyPlates = () => {
      if (showTectonicPlates) {
        if (!map.getSource("tectonic-plates")) {
          map.addSource("tectonic-plates", {
            type: "geojson",
            data: "/data/tectonic-plates.json",
          });
          map.addLayer({
            id: "tectonic-plates-line",
            type: "line",
            source: "tectonic-plates",
            paint: {
              "line-color": "#fb923c",
              "line-width": 1.35,
              "line-dasharray": [3, 2],
              "line-opacity": 0.78,
            },
          });
        } else if (map.getLayer("tectonic-plates-line")) {
          map.setLayoutProperty("tectonic-plates-line", "visibility", "visible");
        }
      } else if (map.getLayer("tectonic-plates-line")) {
        map.setLayoutProperty("tectonic-plates-line", "visibility", "none");
      }
    };
    if (map.isStyleLoaded()) {
      applyPlates();
    } else {
      map.once("load", applyPlates);
    }
    return () => {
      map.off("load", applyPlates);
    };
  }, [showTectonicPlates]);

  // Live Solar Day/Night Terminator Overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const applyTerminator = () => {
      if (showTerminator) {
        const poly = getSolarTerminatorGeoJSON();
        const existing = map.getSource("solar-terminator") as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(poly);
          if (map.getLayer("solar-terminator-fill")) {
            map.setLayoutProperty("solar-terminator-fill", "visibility", "visible");
          }
          if (map.getLayer("solar-terminator-edge")) {
            map.setLayoutProperty("solar-terminator-edge", "visibility", "visible");
          }
        } else {
          map.addSource("solar-terminator", { type: "geojson", data: poly });
          map.addLayer({
            id: "solar-terminator-fill",
            type: "fill",
            source: "solar-terminator",
            paint: {
              "fill-color": "#020614",
              "fill-opacity": 0.42,
            },
          });
          map.addLayer({
            id: "solar-terminator-edge",
            type: "line",
            source: "solar-terminator",
            paint: {
              "line-color": "#38bdf8",
              "line-width": 1.1,
              "line-opacity": 0.45,
            },
          });
        }
      } else {
        if (map.getLayer("solar-terminator-fill")) {
          map.setLayoutProperty("solar-terminator-fill", "visibility", "none");
        }
        if (map.getLayer("solar-terminator-edge")) {
          map.setLayoutProperty("solar-terminator-edge", "visibility", "none");
        }
      }
    };
    if (map.isStyleLoaded()) {
      applyTerminator();
    } else {
      map.once("load", applyTerminator);
    }
    const timer = showTerminator ? window.setInterval(applyTerminator, 60_000) : null;
    return () => {
      if (timer) window.clearInterval(timer);
      map.off("load", applyTerminator);
    };
  }, [showTerminator]);

  // Live ISS Radio Visibility Footprint Ring (~2,200 km radius)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const applyFootprint = () => {
      if (issFootprint && Number.isFinite(issFootprint.lat) && Number.isFinite(issFootprint.lng)) {
        const segs = getIssFootprintSegments(
          issFootprint.lat,
          issFootprint.lng,
          issFootprint.altitudeKm
        );
        const geojson: GeoJSON.Feature<GeoJSON.MultiLineString> = {
          type: "Feature",
          properties: {},
          geometry: { type: "MultiLineString", coordinates: segs },
        };
        const existing = map.getSource("iss-footprint") as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(geojson);
          if (map.getLayer("iss-footprint-line")) {
            map.setLayoutProperty("iss-footprint-line", "visibility", "visible");
          }
        } else {
          map.addSource("iss-footprint", { type: "geojson", data: geojson });
          map.addLayer({
            id: "iss-footprint-line",
            type: "line",
            source: "iss-footprint",
            paint: {
              "line-color": "#34d399",
              "line-width": 1.6,
              "line-dasharray": [4, 2],
              "line-opacity": 0.85,
            },
          });
        }
      } else if (map.getLayer("iss-footprint-line")) {
        map.setLayoutProperty("iss-footprint-line", "visibility", "none");
      }
    };
    if (map.isStyleLoaded()) {
      applyFootprint();
    } else {
      map.once("load", applyFootprint);
    }
    return () => {
      map.off("load", applyFootprint);
    };
  }, [issFootprint]);

  return (
    <div
      style={{ height }}
      className={`relative w-full overflow-hidden rounded-xl border border-white/[0.1] bg-[#040914] ${className}`}
      role="region"
      aria-label="Interactive world map"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Atlas / Satellite basemap switcher */}
      <div
        role="group"
        aria-label="Map basemap style"
        className="absolute top-2.5 left-2.5 z-10 inline-flex rounded-lg border border-white/15 bg-[#040914]/88 p-0.5 text-[11px] font-mono shadow-lg backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() => {
            setHasUserToggledStyle(true);
            setBaseStyle("atlas");
          }}
          aria-pressed={baseStyle === "atlas"}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-1 transition",
            baseStyle === "atlas"
              ? "bg-cyan-400/22 text-cyan-100"
              : "text-slate-400 hover:text-white"
          )}
        >
          <Globe2 className="h-3 w-3" aria-hidden="true" />
          Atlas
        </button>
        <button
          type="button"
          onClick={() => {
            setHasUserToggledStyle(true);
            setBaseStyle("satellite");
          }}
          aria-pressed={baseStyle === "satellite"}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-1 transition",
            baseStyle === "satellite"
              ? "bg-blue-500/30 text-blue-100"
              : "text-slate-400 hover:text-white"
          )}
        >
          <Satellite className="h-3 w-3" aria-hidden="true" />
          Satellite
        </button>
      </div>

      {baseStyle === "satellite" && (
        <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 rounded-md border border-white/10 bg-[#040914]/82 px-2 py-0.5 font-mono text-[9px] text-slate-300 backdrop-blur-sm">
          Imagery © Esri, Earthstar Geographics
        </div>
      )}
    </div>
  );
}

export function WorldMap(props: WorldMapProps) {
  return (
    <ErrorBoundary label="Interactive Map Renderer">
      <WorldMapInner {...props} />
    </ErrorBoundary>
  );
}
