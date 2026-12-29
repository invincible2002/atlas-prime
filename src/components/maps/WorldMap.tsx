"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { feature } from "topojson-client";
import { Globe2, Map as MapIcon, Satellite } from "lucide-react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { MAP_ATTRIBUTIONS, MAP_TILE_SOURCES } from "@/lib/maps/config";
import { useMapsMeta } from "@/lib/maps/useMapsMeta";
import { getIssFootprintSegments, getSolarTerminatorGeoJSON } from "@/lib/utilities/orbital";
import { cn } from "@/lib/utilities/cn";

export type WorldMapStyle = "atlas" | "satellite" | "streets";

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

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

// Module-scope caches so navigating between pages never re-downloads 50m borders or vector styles
let cachedCountries50m: GeoJSON.FeatureCollection | null = null;
let inflightCountries50m: Promise<GeoJSON.FeatureCollection | null> | null = null;
let cachedFiordStyle: maplibregl.StyleSpecification | null = null;

async function loadCountriesGeoJSON(): Promise<GeoJSON.FeatureCollection | null> {
  if (cachedCountries50m) return cachedCountries50m;
  if (!inflightCountries50m) {
    inflightCountries50m = (async () => {
      try {
        const res = await fetch("/data/countries-50m.json");
        if (res.ok) {
          const topo = (await res.json()) as {
            objects?: { countries?: Parameters<typeof feature>[1] };
          };
          if (topo.objects?.countries) {
            const fc = feature(
              topo as unknown as Parameters<typeof feature>[0],
              topo.objects.countries
            ) as unknown as GeoJSON.FeatureCollection;
            cachedCountries50m = fc;
            return fc;
          }
        }
      } catch {
        // Fallback to 1:110m dataset below
      }
      try {
        const res = await fetch("/data/world-110m.json");
        if (!res.ok) return null;
        const fc = (await res.json()) as GeoJSON.FeatureCollection;
        cachedCountries50m = fc;
        return fc;
      } catch {
        return null;
      }
    })().finally(() => {
      inflightCountries50m = null;
    });
  }
  return inflightCountries50m;
}

async function fetchStreetsStyle(): Promise<{
  style: maplibregl.StyleSpecification;
  isFallbackRaster: boolean;
}> {
  if (cachedFiordStyle) {
    return { style: cachedFiordStyle, isFallbackRaster: false };
  }
  try {
    const res = await fetch(MAP_TILE_SOURCES.openFreeMapStyles.fiord, {
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const styleJson = (await res.json()) as maplibregl.StyleSpecification;
      if (styleJson && Array.isArray(styleJson.layers) && styleJson.sources) {
        cachedFiordStyle = styleJson;
        return { style: styleJson, isFallbackRaster: false };
      }
    }
  } catch {
    // Fall back to Esri World Street Map raster tiles
  }
  return {
    style: {
      version: 8,
      sources: {
        esri_streets: {
          type: "raster",
          tiles: [MAP_TILE_SOURCES.esriStreetMap],
          tileSize: 256,
          maxzoom: 19,
        },
      },
      layers: [
        { id: "background", type: "background", paint: { "background-color": "#040914" } },
        { id: "esri-streets-layer", type: "raster", source: "esri_streets" },
      ],
    },
    isFallbackRaster: true,
  };
}

function buildAtlasSatelliteStyle(isSat: boolean): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      sat_imagery: {
        type: "raster",
        tiles: [MAP_TILE_SOURCES.esriImagery],
        tileSize: 256,
        maxzoom: 19,
      },
      sat_transport: {
        type: "raster",
        tiles: [MAP_TILE_SOURCES.esriTransportation],
        tileSize: 256,
        maxzoom: 19,
      },
      sat_labels: {
        type: "raster",
        tiles: [MAP_TILE_SOURCES.esriBoundariesLabels],
        tileSize: 256,
        maxzoom: 19,
      },
      countries: {
        type: "geojson",
        data: EMPTY_FC,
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
        layout: { visibility: isSat ? "visible" : "none" },
      },
      {
        id: "countries-fill",
        type: "fill",
        source: "countries",
        paint: {
          "fill-color": "#0d1f3c",
          "fill-opacity": isSat ? 0 : 0.92,
        },
      },
      {
        id: "countries-border",
        type: "line",
        source: "countries",
        paint: {
          "line-color": "#22d3ee",
          "line-opacity": isSat ? 0.45 : 0.28,
          "line-width": 0.85,
        },
      },
      {
        id: "sat-transport-layer",
        type: "raster",
        source: "sat_transport",
        minzoom: 8,
        layout: { visibility: isSat ? "visible" : "none" },
        paint: { "raster-opacity": 0.78 },
      },
      {
        id: "sat-labels-layer",
        type: "raster",
        source: "sat_labels",
        layout: { visibility: isSat ? "visible" : "none" },
        paint: { "raster-opacity": 0.9 },
      },
    ],
  };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function findFirstSymbolLayerId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers ?? [];
  return layers.find((l) => l.type === "symbol")?.id;
}

function buildEnrichedCountries(
  base: GeoJSON.FeatureCollection,
  choropleth: ChoroplethConfig | undefined
): GeoJSON.FeatureCollection {
  const mode = choropleth?.mode ?? "none";
  const mapValues = choropleth?.valuesByCcn3 ?? {};
  return {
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
}

function syncMapBaseAndChoropleth(
  map: maplibregl.Map,
  style: WorldMapStyle,
  mode: ChoroplethConfig["mode"]
) {
  const isSat = style === "satellite";
  const isStreets = style === "streets";
  if (map.getLayer("sat-imagery-layer")) {
    map.setLayoutProperty("sat-imagery-layer", "visibility", isSat ? "visible" : "none");
  }
  if (map.getLayer("sat-transport-layer")) {
    map.setLayoutProperty("sat-transport-layer", "visibility", isSat ? "visible" : "none");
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
      isSat ? (mode === "none" ? 0 : 0.48) : isStreets ? (mode === "none" ? 0 : 0.42) : mode === "none" ? 0.92 : 0.88
    );
  }
  if (map.getLayer("countries-border")) {
    map.setPaintProperty(
      "countries-border",
      "line-opacity",
      isSat ? (mode === "none" ? 0.45 : 0.62) : isStreets ? (mode === "none" ? 0.35 : 0.55) : mode === "none" ? 0.28 : 0.4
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
  const mapsMeta = useMapsMeta();
  const initialPrefStyle = defaultBaseStyle ?? prefs.defaultMapStyle;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerObjsRef = useRef<maplibregl.Marker[]>([]);
  const worldGeoJsonRef = useRef<GeoJSON.FeatureCollection | null>(cachedCountries50m);
  const styleFamilyRef = useRef<"atlas-sat" | "streets">(
    initialPrefStyle === "streets" ? "streets" : "atlas-sat"
  );
  const choroplethRef = useRef<ChoroplethConfig | undefined>(choropleth);
  const onSelectCountryRef = useRef<((cca3: string) => void) | undefined>(onSelectCountry);
  const showOrbitTrackRef = useRef(showOrbitTrack);
  const routeSegmentsRef = useRef(routeSegments);
  const showTectonicPlatesRef = useRef(showTectonicPlates);
  const showTerminatorRef = useRef(showTerminator);
  const issFootprintRef = useRef(issFootprint);

  const [baseStyle, setBaseStyle] = useState<WorldMapStyle>(initialPrefStyle);
  const [streetsFallbackRaster, setStreetsFallbackRaster] = useState(false);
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
    showOrbitTrackRef.current = showOrbitTrack;
    routeSegmentsRef.current = routeSegments;
    showTectonicPlatesRef.current = showTectonicPlates;
    showTerminatorRef.current = showTerminator;
    issFootprintRef.current = issFootprint;
  }, [
    choropleth,
    onSelectCountry,
    showOrbitTrack,
    routeSegments,
    showTectonicPlates,
    showTerminator,
    issFootprint,
  ]);

  useEffect(() => {
    baseStyleRef.current = baseStyle;
  }, [baseStyle]);

  const applyCountriesLayer = useCallback(async (map: maplibregl.Map) => {
    if (!map.getSource("countries")) {
      const beforeId = styleFamilyRef.current === "streets" ? findFirstSymbolLayerId(map) : undefined;
      map.addSource("countries", { type: "geojson", data: EMPTY_FC });
      map.addLayer(
        {
          id: "countries-fill",
          type: "fill",
          source: "countries",
          paint: {
            "fill-color": "#0d1f3c",
            "fill-opacity": 0,
          },
        },
        beforeId
      );
      map.addLayer(
        {
          id: "countries-border",
          type: "line",
          source: "countries",
          paint: {
            "line-color": "#22d3ee",
            "line-opacity": 0.35,
            "line-width": 0.85,
          },
        },
        beforeId
      );
    }

    if (!worldGeoJsonRef.current) {
      worldGeoJsonRef.current = await loadCountriesGeoJSON();
    }
    if (!worldGeoJsonRef.current || mapRef.current !== map) return;
    const src = map.getSource("countries") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    src.setData(buildEnrichedCountries(worldGeoJsonRef.current, choroplethRef.current));
    syncMapBaseAndChoropleth(map, baseStyleRef.current, choroplethRef.current?.mode ?? "none");
  }, []);

  const rehydrateOverlays = useCallback(
    (map: maplibregl.Map) => {
      void applyCountriesLayer(map);

      if (showTectonicPlatesRef.current) {
        if (!map.getSource("tectonic-plates")) {
          map.addSource("tectonic-plates", { type: "geojson", data: "/data/tectonic-plates.json" });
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
      }

      if (showTerminatorRef.current) {
        const poly = getSolarTerminatorGeoJSON();
        const existing = map.getSource("solar-terminator") as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(poly);
        } else {
          map.addSource("solar-terminator", { type: "geojson", data: poly });
          map.addLayer({
            id: "solar-terminator-fill",
            type: "fill",
            source: "solar-terminator",
            paint: { "fill-color": "#020614", "fill-opacity": 0.42 },
          });
          map.addLayer({
            id: "solar-terminator-edge",
            type: "line",
            source: "solar-terminator",
            paint: { "line-color": "#38bdf8", "line-width": 1.1, "line-opacity": 0.45 },
          });
        }
      }

      const fp = issFootprintRef.current;
      if (fp && Number.isFinite(fp.lat) && Number.isFinite(fp.lng)) {
        const segs = getIssFootprintSegments(fp.lat, fp.lng, fp.altitudeKm);
        const geojson: GeoJSON.Feature<GeoJSON.MultiLineString> = {
          type: "Feature",
          properties: {},
          geometry: { type: "MultiLineString", coordinates: segs },
        };
        const existing = map.getSource("iss-footprint") as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(geojson);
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
      }

      const orbit = showOrbitTrackRef.current;
      if (orbit && orbit.length >= 2) {
        const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: orbit },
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
      }

      const routes = (routeSegmentsRef.current ?? []).filter((seg) => seg.length >= 2);
      if (routes.length > 0) {
        const geojson: GeoJSON.Feature<GeoJSON.MultiLineString> = {
          type: "Feature",
          properties: {},
          geometry: { type: "MultiLineString", coordinates: routes },
        };
        const existing = map.getSource("route-arc") as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(geojson);
        } else {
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
      }
    },
    [applyCountriesLayer]
  );

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const isInitialSat = initialPrefStyle === "satellite";
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildAtlasSatelliteStyle(isInitialSat),
      center,
      zoom,
      minZoom: 1,
      maxZoom: 18,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const hoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });

    map.on("style.load", () => {
      rehydrateOverlays(map);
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

    if (initialPrefStyle === "streets") {
      void fetchStreetsStyle().then(({ style, isFallbackRaster }) => {
        if (mapRef.current !== map || baseStyleRef.current !== "streets") return;
        styleFamilyRef.current = "streets";
        setStreetsFallbackRaster(isFallbackRaster);
        map.setStyle(style);
      });
    }

    return () => {
      hoverPopup.remove();
      markerObjsRef.current.forEach((m) => m.remove());
      markerObjsRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Atlas, Satellite (instant visibility toggle), and 2026 Vector Streets
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let cancelled = false;

    if (baseStyle === "streets") {
      if (styleFamilyRef.current === "streets") return;
      void fetchStreetsStyle().then(({ style, isFallbackRaster }) => {
        if (cancelled || mapRef.current !== map || baseStyleRef.current !== "streets") return;
        styleFamilyRef.current = "streets";
        setStreetsFallbackRaster(isFallbackRaster);
        map.setStyle(style);
      });
      return () => {
        cancelled = true;
      };
    }

    if (styleFamilyRef.current === "streets") {
      styleFamilyRef.current = "atlas-sat";
      map.setStyle(buildAtlasSatelliteStyle(baseStyle === "satellite"));
      return;
    }

    const sync = () => {
      syncMapBaseAndChoropleth(map, baseStyle, choroplethRef.current?.mode ?? "none");
    };
    sync();
    if (!map.isStyleLoaded()) {
      map.once("style.load", sync);
    }
    return () => {
      map.off("style.load", sync);
    };
  }, [baseStyle]);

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
        geometry: { type: "LineString", coordinates: showOrbitTrack },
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

    if (map.isStyleLoaded()) addTrack();
    else map.once("style.load", addTrack);
  }, [showOrbitTrack]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updateRoute = () => {
      const coords = (routeSegments ?? []).filter((seg) => seg.length >= 2);
      const geojson: GeoJSON.Feature<GeoJSON.MultiLineString> = {
        type: "Feature",
        properties: {},
        geometry: { type: "MultiLineString", coordinates: coords },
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

    if (map.isStyleLoaded()) updateRoute();
    else map.once("style.load", updateRoute);
  }, [routeSegments]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      void applyCountriesLayer(map);
    } else {
      map.once("style.load", () => {
        void applyCountriesLayer(map);
      });
    }
  }, [choropleth, applyCountriesLayer]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const applyPlates = () => {
      if (showTectonicPlates) {
        if (!map.getSource("tectonic-plates")) {
          map.addSource("tectonic-plates", { type: "geojson", data: "/data/tectonic-plates.json" });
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
    if (map.isStyleLoaded()) applyPlates();
    else map.once("style.load", applyPlates);
    return () => {
      map.off("style.load", applyPlates);
    };
  }, [showTectonicPlates]);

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
            paint: { "fill-color": "#020614", "fill-opacity": 0.42 },
          });
          map.addLayer({
            id: "solar-terminator-edge",
            type: "line",
            source: "solar-terminator",
            paint: { "line-color": "#38bdf8", "line-width": 1.1, "line-opacity": 0.45 },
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
    if (map.isStyleLoaded()) applyTerminator();
    else map.once("style.load", applyTerminator);
    const timer = showTerminator ? window.setInterval(applyTerminator, 60_000) : null;
    return () => {
      if (timer) window.clearInterval(timer);
      map.off("style.load", applyTerminator);
    };
  }, [showTerminator]);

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
    if (map.isStyleLoaded()) applyFootprint();
    else map.once("style.load", applyFootprint);
    return () => {
      map.off("style.load", applyFootprint);
    };
  }, [issFootprint]);

  const attributionText =
    baseStyle === "satellite"
      ? MAP_ATTRIBUTIONS.esriImageryWithRoads
      : baseStyle === "streets"
        ? streetsFallbackRaster
          ? MAP_ATTRIBUTIONS.esriStreets
          : `${MAP_ATTRIBUTIONS.openFreeMapVector}${mapsMeta?.osmVectorSnapshot ? ` · OSM ${mapsMeta.osmVectorSnapshot}` : ""}`
        : MAP_ATTRIBUTIONS.naturalEarth50m;

  return (
    <div
      style={{ height }}
      className={`relative w-full overflow-hidden rounded-xl border border-white/[0.1] bg-[#040914] ${className}`}
      role="region"
      aria-label="Interactive world map"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Atlas / Satellite / 2026 Streets basemap switcher */}
      <div
        role="group"
        aria-label="Map basemap style"
        className="absolute top-2.5 left-2.5 z-10 inline-flex max-w-[calc(100%-3.5rem)] overflow-x-auto no-scrollbar rounded-lg border border-white/15 bg-[#040914]/88 p-0.5 text-[11px] font-mono shadow-lg backdrop-blur-md"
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
        <button
          type="button"
          onClick={() => {
            setHasUserToggledStyle(true);
            setBaseStyle("streets");
          }}
          aria-pressed={baseStyle === "streets"}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-1 transition",
            baseStyle === "streets"
              ? "bg-emerald-500/25 text-emerald-100"
              : "text-slate-400 hover:text-white"
          )}
        >
          <MapIcon className="h-3 w-3" aria-hidden="true" />
          Streets
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 max-w-[calc(100%-1.5rem)] truncate rounded-md border border-white/10 bg-[#040914]/82 px-2 py-0.5 font-mono text-[9px] text-slate-300 backdrop-blur-sm">
        {attributionText}
      </div>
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
