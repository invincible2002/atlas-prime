export type DataProvenance = "LIVE" | "HISTORICAL" | "SAMPLE" | "UNAVAILABLE";

export interface ProvenanceMeta {
  status: DataProvenance;
  source: string;
  sourceUrl?: string;
  fetchedAt: string;
  note?: string;
}

export interface ApiEnvelope<T> {
  data: T;
  meta: ProvenanceMeta;
}

export interface GlobeHub {
  id: string;
  name: string;
  country: string;
  isoCode: string;
  region: string;
  lat: number;
  lng: number;
  type: "capital" | "research" | "spaceport" | "observatory" | "financial";
  summary: string;
  timezone: string;
}

export interface GlobeArc {
  id: string;
  from: string;
  to: string;
  category: "fiber" | "orbital" | "research" | "climate";
}

export interface CountrySummary {
  cca2: string;
  cca3: string;
  ccn3?: string;
  name: string;
  officialName: string;
  capital: string;
  region: string;
  subregion: string;
  population: number;
  area: number;
  latlng: [number, number];
  flagSvg: string;
  flagPng: string;
  currencies: Array<{ code: string; name: string; symbol?: string }>;
  languages: string[];
  timezones: string[];
  borders: string[];
  independent: boolean;
  unMember: boolean;
  tld: string[];
  continents: string[];
}

export interface HistoricalPoint {
  year: number;
  value: number | null;
}

export interface CountryIndicators {
  code: string;
  gdpUsd: HistoricalPoint[];
  gdpPerCapita: HistoricalPoint[];
  populationHistory: HistoricalPoint[];
  co2PerCapita: HistoricalPoint[];
  internetUsersPct: HistoricalPoint[];
  lifeExpectancy: HistoricalPoint[];
}

export interface WeatherSnapshot {
  locationName: string;
  country?: string;
  lat: number;
  lng: number;
  timezone: string;
  utcOffsetSeconds?: number;
  elevationM?: number;
  current: {
    temperatureC: number;
    apparentTemperatureC: number;
    humidityPct: number;
    windSpeedKmh: number;
    windDirectionDeg: number;
    pressureHpa: number;
    cloudCoverPct: number;
    precipitationMm: number;
    weatherCode: number;
    condition: string;
    isDay: boolean;
    observedAt: string;
  };
  daily: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationProbPct: number;
    windMaxKmh: number;
    weatherCode: number;
    condition: string;
    sunrise?: string;
    sunset?: string;
  }>;
  hourly: Array<{
    time: string;
    temperatureC: number;
    humidityPct: number;
    windSpeedKmh: number;
    pressureHpa: number;
  }>;
  airQuality?: {
    usAqi: number | null;
    pm25: number | null;
    pm10: number | null;
    ozone: number | null;
    nitrogenDioxide: number | null;
    category: string;
  };
}

export interface GlobalHubWeather {
  id: string;
  name: string;
  country: string;
  region: string;
  type: GlobeHub["type"];
  lat: number;
  lng: number;
  timezone: string;
  utcOffsetSeconds?: number;
  temperatureC: number;
  apparentTemperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  pressureHpa: number;
  cloudCoverPct: number;
  precipitationMm: number;
  weatherCode: number;
  condition: string;
  isDay: boolean;
  usAqi: number | null;
  pm25: number | null;
  aqiCategory: string;
}

export type NewsCategory =
  | "All"
  | "World"
  | "Technology"
  | "Science"
  | "Space"
  | "Environment"
  | "Economy"
  | "Politics"
  | "Security";

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  category: Exclude<NewsCategory, "All">;
  publishedAt: string;
  region?: string;
  imageUrl?: string | null;
}

export interface NaturalEvent {
  id: string;
  title: string;
  category: string;
  sourceUrl?: string;
  date: string;
  lat: number;
  lng: number;
  magnitudeValue?: number | null;
  magnitudeUnit?: string | null;
  closed: boolean;
}

export interface IssTelemetry {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  altitudeKm: number;
  velocityKmh: number;
  visibility: string;
  footprintKm: number;
  timestamp: number;
  solarLat: number;
  solarLon: number;
}

export interface SatelliteCatalogEntry {
  name: string;
  noradId: number;
  objectId: string;
  epoch: string;
  meanMotion: number;
  eccentricity: number;
  inclinationDeg: number;
  periodMinutes: number;
  approxAltitudeKm: number;
  group: string;
}

export interface SpaceLaunch {
  id: string;
  name: string;
  status: string;
  net: string;
  provider: string;
  rocket: string;
  missionDescription: string;
  padName: string;
  locationName: string;
  countryCode?: string;
  imageUrl?: string | null;
  url?: string;
}

export interface AssistantCitation {
  label: string;
  source: string;
  url?: string;
  provenance: DataProvenance;
}

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: "AI_SYNTHESIS" | "DATA_MODE";
  citations?: AssistantCitation[];
  uncertainty?: string;
  createdAt: string;
}

export type LocationPrecision =
  | "EXACT_ADDRESS"
  | "STREET_ROAD"
  | "LANDMARK_BUILDING"
  | "VILLAGE_CENTROID"
  | "LOCALITY_NEIGHBOURHOOD"
  | "POSTAL_CODE"
  | "ADMINISTRATIVE"
  | "COORDINATES"
  | "APPROXIMATE";

export type LocationSourceName =
  | "Google Geocoding"
  | "OpenStreetMap Nominatim"
  | "Photon (Komoot)"
  | "India Post + OpenStreetMap"
  | "Direct Coordinates";

export interface LocationResult {
  id: string;
  name: string;
  displayName: string;
  formattedAddress: string;
  houseNumber?: string;
  road?: string;
  locality?: string;
  mandal?: string;
  district?: string;
  state?: string;
  country?: string;
  countryCode?: string;
  postalCode?: string;
  lat: number;
  lng: number;
  boundingBox?: [number, number, number, number]; // [south, north, west, east]
  category?: string;
  type?: string;
  precision: LocationPrecision;
  precisionLabel: string;
  uncertaintyRadiusMeters: number;
  source: LocationSourceName;
  postOfficeMeta?: {
    officeName: string;
    branchType?: string;
    deliveryStatus?: string;
  };
  limitationNote?: string;
  externalUrl?: string;
}

export interface LocationProviderStatus {
  provider: string;
  status: "LIVE" | "SKIPPED" | "UNAVAILABLE" | "RATE_LIMITED";
  resultCount: number;
  note?: string;
}

export interface LocationSearchResponse {
  query: string;
  results: LocationResult[];
  providersUsed: string[];
  providersStatus: LocationProviderStatus[];
  detectedPinCode?: string;
  detectedCoordinates?: { lat: number; lng: number };
  limitationNote?: string;
  fetchedAt: string;
}

export interface EarthquakeEvent {
  id: string;
  title: string;
  place: string;
  magnitude: number;
  depthKm: number;
  lat: number;
  lng: number;
  time: string;
  url: string;
  tsunami: boolean;
  alert?: string | null;
}

export interface RadarFrame {
  time: number;
  path: string;
}

export interface RadarMeta {
  host: string;
  past: RadarFrame[];
  nowcast: RadarFrame[];
  fetchedAt: string;
}

export interface AtmosphericGridPoint {
  lat: number;
  lng: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  cloudCoverPct: number;
  precipitationMm: number;
}

export interface AtmosphericGrid {
  cols: number;
  rows: number;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  points: AtmosphericGridPoint[];
}

export interface SpaceWeatherSummary {
  kpIndex: number | null;
  estimatedKp: number | null;
  geomagneticLevel: string;
  auroraOutlook: string;
  solarWindKms: number | null;
  solarFluxSfu: number | null;
  updatedAt: string;
}

export interface GlobalAlert {
  id: string;
  domain: "seismic" | "air-quality" | "space" | "event" | "news" | "disaster";
  severity: "critical" | "warning" | "advisory";
  title: string;
  detail: string;
  metricLabel: string;
  href: string;
  external?: boolean;
  isNew?: boolean;
  timestamp: string;
  source: string;
}

export interface AlertCounts {
  critical: number;
  warning: number;
  advisory: number;
}

export interface AlertsResponse extends ApiEnvelope<GlobalAlert[]> {
  latestNews: NewsItem[];
  refreshIntervalSec: number;
  totalAlerts: number;
  page: number;
  totalPages: number;
  pageSize: number;
  newCount: number;
  counts: AlertCounts;
}
