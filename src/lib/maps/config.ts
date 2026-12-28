export const MAP_TILE_SOURCES = {
  // Weekly OpenStreetMap vector planet hosted by OpenFreeMap (keyless, CORS enabled)
  openFreeMapPlanetJson: "https://tiles.openfreemap.org/planet",
  openFreeMapStyles: {
    fiord: "https://tiles.openfreemap.org/styles/fiord",
    dark: "https://tiles.openfreemap.org/styles/dark",
    liberty: "https://tiles.openfreemap.org/styles/liberty",
    bright: "https://tiles.openfreemap.org/styles/bright",
  },
  // Esri ArcGIS Online rolling-updated public tiles (v11.3 / v11.5)
  esriImagery:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  esriBoundariesLabels:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
  esriTransportation:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
  esriStreetMap:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  esriDarkBase:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  esriDarkLabels:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  // Live minutely OpenStreetMap raster tiles & OpenTopoMap
  osmRaster: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  openTopo: "https://a.tile.opentopomap.org/{z}/{x}/{y}.png",
} as const;

export const MAP_ATTRIBUTIONS = {
  esriImagery: "Imagery © Esri, Vantor, Earthstar Geographics",
  esriImageryWithRoads: "Imagery © Esri, Vantor, Earthstar Geographics · Roads & Labels © Esri",
  esriStreets: "Streets © Esri, HERE, Garmin, © OpenStreetMap contributors",
  esriDark: "Dark Canvas © Esri, HERE, Garmin, © OpenStreetMap",
  osmRaster: "© OpenStreetMap contributors",
  openTopo: "© OpenStreetMap · © OpenTopoMap",
  openFreeMapVector: "OpenFreeMap © OpenMapTiles · Data © OpenStreetMap contributors",
  naturalEarth50m: "Borders: Natural Earth 1:50m (241 territories)",
} as const;

export interface MapsMetaResponse {
  osmVectorSnapshot: string | null;
  openFreeMapVersion: string | null;
  planetMaxZoom: number | null;
  imagerySource: string;
  streetsSource: string;
  status: "LIVE" | "UNAVAILABLE";
  checkedAt: string;
}

export function formatPlanetDate(tileUrl: string | undefined): string | null {
  if (!tileUrl) return null;
  const match = tileUrl.match(/\/(\d{4})(\d{2})(\d{2})_\d{6}/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}
