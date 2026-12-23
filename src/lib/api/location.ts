import { fetchWithTimeout, getCached, setCached } from "@/lib/api/http";
import type {
  LocationPrecision,
  LocationProviderStatus,
  LocationResult,
  LocationSearchResponse,
} from "@/types";

const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
const PHOTON_BASE = "https://photon.komoot.io/api/";
const INDIA_POST_BASE = "https://api.postalpincode.in/pincode/";
const USER_AGENT = "ATLAS-PRIME-Global-Intelligence/1.0 (precision-location-search)";

const PRECISION_META: Record<LocationPrecision, { label: string; radiusM: number; rank: number }> = {
  COORDINATES: { label: "Exact Coordinates", radiusM: 15, rank: 100 },
  EXACT_ADDRESS: { label: "Exact Street Address", radiusM: 25, rank: 95 },
  LANDMARK_BUILDING: { label: "Building / Landmark", radiusM: 60, rank: 90 },
  STREET_ROAD: { label: "Street / Road Location", radiusM: 120, rank: 85 },
  LOCALITY_NEIGHBOURHOOD: { label: "Locality / Residential Area", radiusM: 450, rank: 75 },
  VILLAGE_CENTROID: { label: "Village / Settlement Centroid", radiusM: 800, rank: 78 },
  POSTAL_CODE: { label: "Postal / PIN Code Area", radiusM: 2200, rank: 68 },
  ADMINISTRATIVE: { label: "Administrative Boundary", radiusM: 12000, rank: 52 },
  APPROXIMATE: { label: "Approximate Match", radiusM: 4000, rank: 35 },
};

export function parseCoordinates(input: string): { lat: number; lng: number } | null {
  const s = input.trim();
  // Format: 16.5062, 80.6480 or 16.5062 80.6480
  const decimalMatch = s.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (decimalMatch) {
    const lat = Number(decimalMatch[1]);
    const lng = Number(decimalMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }
  // Format: 16.5062°N, 80.6480°E
  const cardinalMatch = s.match(
    /^(\d{1,2}(?:\.\d+)?)\s*°?\s*([NSns])\s*[,;\s]\s*(\d{1,3}(?:\.\d+)?)\s*°?\s*([EWew])$/
  );
  if (cardinalMatch) {
    const lat = Number(cardinalMatch[1]) * (cardinalMatch[2].toUpperCase() === "S" ? -1 : 1);
    const lng = Number(cardinalMatch[3]) * (cardinalMatch[4].toUpperCase() === "W" ? -1 : 1);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }
  return null;
}

export function extractIndianPinCode(input: string): string | null {
  const trimmed = input.trim();
  if (/^[1-9]\d{5}$/.test(trimmed)) return trimmed;
  const embedded = trimmed.match(/\b([1-9]\d{5})\b/);
  return embedded ? embedded[1] : null;
}

function classifyNominatimPrecision(
  cls: string | undefined,
  type: string | undefined,
  addresstype: string | undefined,
  addr: Record<string, string | undefined>
): LocationPrecision {
  if (addr.house_number && (addr.road || addr.street)) return "EXACT_ADDRESS";
  const key = (addresstype || type || "").toLowerCase();
  const c = (cls || "").toLowerCase();
  if (["village", "hamlet", "isolated_dwelling", "farm", "allotments"].includes(key)) {
    return "VILLAGE_CENTROID";
  }
  if (["road", "residential", "tertiary", "secondary", "primary", "trunk", "unclassified", "track", "path", "footway", "living_street", "pedestrian"].includes(key) || c === "highway") {
    return "STREET_ROAD";
  }
  if (["suburb", "neighbourhood", "quarter", "city_district", "borough"].includes(key)) {
    return "LOCALITY_NEIGHBOURHOOD";
  }
  if (["postcode"].includes(key)) return "POSTAL_CODE";
  if (
    ["building", "house", "apartments", "commercial", "school", "hospital", "university", "place_of_worship", "temple", "mosque", "church", "railway", "station", "aerodrome", "park", "attraction", "monument", "memorial"].includes(key) ||
    ["amenity", "tourism", "historic", "building", "shop", "office", "healthcare", "leisure"].includes(c)
  ) {
    return "LANDMARK_BUILDING";
  }
  if (["country", "state", "region", "province", "state_district", "county", "district", "municipality", "city", "town", "administrative"].includes(key) || c === "boundary") {
    return "ADMINISTRATIVE";
  }
  return "APPROXIMATE";
}

function classifyPhotonPrecision(props: PhotonProperties): LocationPrecision {
  if (props.housenumber && props.street) return "EXACT_ADDRESS";
  const t = (props.type || "").toLowerCase();
  const ov = (props.osm_value || "").toLowerCase();
  const ok = (props.osm_key || "").toLowerCase();
  if (["village", "hamlet", "isolated_dwelling", "farm"].includes(ov)) return "VILLAGE_CENTROID";
  if (t === "street" || ok === "highway") return "STREET_ROAD";
  if (t === "district" || t === "locality" || ["suburb", "neighbourhood", "quarter"].includes(ov)) {
    return "LOCALITY_NEIGHBOURHOOD";
  }
  if (t === "house" || ["amenity", "tourism", "historic", "building", "shop", "leisure"].includes(ok)) {
    return "LANDMARK_BUILDING";
  }
  if (["country", "state", "county", "city", "town", "administrative"].includes(t) || ok === "boundary") {
    return "ADMINISTRATIVE";
  }
  if (props.postcode && !props.street && !props.name) return "POSTAL_CODE";
  return "APPROXIMATE";
}

function buildFormattedAddress(parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const p = raw?.trim();
    if (!p) continue;
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(p);
    }
  }
  return out.join(", ");
}

function extractIndianHierarchy(addr: Record<string, string | undefined>) {
  const locality =
    addr.village ||
    addr.hamlet ||
    addr.isolated_dwelling ||
    addr.neighbourhood ||
    addr.suburb ||
    addr.quarter ||
    addr.town ||
    addr.city ||
    addr.municipality;

  // Nominatim uses `county` for Mandals / Taluks / Tehsils in India
  const mandal =
    addr.county ||
    addr.subdistrict ||
    addr.city_district ||
    addr.municipality;

  const district = addr.state_district || addr.district;
  const state = addr.state || addr.region || addr.province;
  const country = addr.country;
  const countryCode = addr.country_code?.toUpperCase();
  const postalCode = addr.postcode;
  const road = addr.road || addr.street || addr.pedestrian || addr.footway;
  const houseNumber = addr.house_number;

  return { locality, mandal, district, state, country, countryCode, postalCode, road, houseNumber };
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  class?: string;
  type?: string;
  addresstype?: string;
  boundingbox?: [string, string, string, string];
  address?: Record<string, string | undefined>;
}

async function queryNominatim(
  query: string,
  opts: { lang?: string; countryCode?: string; limit?: number }
): Promise<{ results: LocationResult[]; status: LocationProviderStatus }> {
  const params = new URLSearchParams({
    format: "jsonv2",
    addressdetails: "1",
    extratags: "0",
    limit: String(opts.limit ?? 10),
    q: query,
  });
  if (opts.countryCode) params.set("countrycodes", opts.countryCode.toLowerCase());
  const url = `${NOMINATIM_BASE}/search?${params.toString()}`;

  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          "User-Agent": USER_AGENT,
          "Accept-Language": opts.lang ? `${opts.lang},en;q=0.8` : "en",
        },
      },
      9000
    );
    if (res.status === 429) {
      return {
        results: [],
        status: {
          provider: "OpenStreetMap Nominatim",
          status: "RATE_LIMITED",
          resultCount: 0,
          note: "Nominatim rate limit reached. Retrying or relying on supplementary sources.",
        },
      };
    }
    if (!res.ok) {
      return {
        results: [],
        status: {
          provider: "OpenStreetMap Nominatim",
          status: "UNAVAILABLE",
          resultCount: 0,
          note: `Upstream HTTP ${res.status}`,
        },
      };
    }
    const raw = (await res.json()) as NominatimItem[];
    const results: LocationResult[] = (Array.isArray(raw) ? raw : []).map((item) => {
      const addr = item.address ?? {};
      const h = extractIndianHierarchy(addr);
      const precision = classifyNominatimPrecision(item.class, item.type, item.addresstype, addr);
      const pMeta = PRECISION_META[precision];
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      const bbox: [number, number, number, number] | undefined =
        item.boundingbox && item.boundingbox.length === 4
          ? [
              Number(item.boundingbox[0]),
              Number(item.boundingbox[1]),
              Number(item.boundingbox[2]),
              Number(item.boundingbox[3]),
            ]
          : undefined;
      const primaryName = item.name?.trim() || h.road || h.locality || item.display_name.split(",")[0];
      return {
        id: `osm-${item.place_id}`,
        name: primaryName,
        displayName: item.display_name,
        formattedAddress: item.display_name,
        houseNumber: h.houseNumber,
        road: h.road,
        locality: h.locality,
        mandal: h.mandal,
        district: h.district,
        state: h.state,
        country: h.country,
        countryCode: h.countryCode,
        postalCode: h.postalCode,
        lat,
        lng,
        boundingBox: bbox,
        category: item.class,
        type: item.addresstype || item.type,
        precision,
        precisionLabel: pMeta.label,
        uncertaintyRadiusMeters: pMeta.radiusM,
        source: "OpenStreetMap Nominatim",
        externalUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
      };
    });

    return {
      results,
      status: {
        provider: "OpenStreetMap Nominatim",
        status: "LIVE",
        resultCount: results.length,
      },
    };
  } catch (err) {
    return {
      results: [],
      status: {
        provider: "OpenStreetMap Nominatim",
        status: "UNAVAILABLE",
        resultCount: 0,
        note: err instanceof Error ? err.message : "Request failed",
      },
    };
  }
}

interface PhotonProperties {
  osm_id?: number;
  osm_type?: string;
  osm_key?: string;
  osm_value?: string;
  type?: string;
  name?: string;
  housenumber?: string;
  street?: string;
  locality?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  countrycode?: string;
  postcode?: string;
}

interface PhotonResponse {
  features?: Array<{
    geometry: { coordinates: [number, number] };
    properties: PhotonProperties;
  }>;
}

async function queryPhoton(
  query: string,
  opts: { lang?: string; limit?: number; countryCode?: string }
): Promise<{ results: LocationResult[]; status: LocationProviderStatus }> {
  const params = new URLSearchParams({
    q: query,
    limit: String(opts.limit ?? 10),
  });
  // Photon supports default, en, de, fr natively
  if (opts.lang && ["en", "de", "fr"].includes(opts.lang)) {
    params.set("lang", opts.lang);
  }
  const url = `${PHOTON_BASE}?${params.toString()}`;

  try {
    const res = await fetchWithTimeout(url, { headers: { "User-Agent": USER_AGENT } }, 8000);
    if (res.status === 429) {
      return {
        results: [],
        status: {
          provider: "Photon (Komoot)",
          status: "RATE_LIMITED",
          resultCount: 0,
          note: "Photon rate limit reached.",
        },
      };
    }
    if (!res.ok) {
      return {
        results: [],
        status: {
          provider: "Photon (Komoot)",
          status: "UNAVAILABLE",
          resultCount: 0,
          note: `Upstream HTTP ${res.status}`,
        },
      };
    }
    const raw = (await res.json()) as PhotonResponse;
    let features = raw.features ?? [];
    if (opts.countryCode) {
      const target = opts.countryCode.toUpperCase();
      features = features.filter((f) => f.properties.countrycode?.toUpperCase() === target);
    }

    const results: LocationResult[] = features.map((f, idx) => {
      const p = f.properties;
      const [lng, lat] = f.geometry.coordinates;
      const precision = classifyPhotonPrecision(p);
      const pMeta = PRECISION_META[precision];
      const locality = p.locality || p.district || p.city || p.name;
      const formatted = buildFormattedAddress([
        p.housenumber ? `${p.housenumber} ${p.street ?? ""}`.trim() : p.street,
        p.name,
        p.locality,
        p.district,
        p.city,
        p.county,
        p.state,
        p.postcode,
        p.country,
      ]);

      return {
        id: `photon-${p.osm_type ?? "x"}-${p.osm_id ?? idx}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
        name: p.name || p.street || p.locality || formatted.split(",")[0] || query,
        displayName: formatted,
        formattedAddress: formatted,
        houseNumber: p.housenumber,
        road: p.street,
        locality,
        mandal: p.county,
        district: p.district !== locality ? p.district : undefined,
        state: p.state,
        country: p.country,
        countryCode: p.countrycode?.toUpperCase(),
        postalCode: p.postcode,
        lat,
        lng,
        category: p.osm_key,
        type: p.osm_value || p.type,
        precision,
        precisionLabel: pMeta.label,
        uncertaintyRadiusMeters: pMeta.radiusM,
        source: "Photon (Komoot)",
        externalUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
      };
    });

    return {
      results,
      status: {
        provider: "Photon (Komoot)",
        status: "LIVE",
        resultCount: results.length,
      },
    };
  } catch (err) {
    return {
      results: [],
      status: {
        provider: "Photon (Komoot)",
        status: "UNAVAILABLE",
        resultCount: 0,
        note: err instanceof Error ? err.message : "Request failed",
      },
    };
  }
}

interface GoogleGeocodeResponse {
  status: string;
  results?: Array<{
    place_id: string;
    formatted_address: string;
    geometry: {
      location: { lat: number; lng: number };
      location_type: "ROOFTOP" | "RANGE_INTERPOLATED" | "GEOMETRIC_CENTER" | "APPROXIMATE";
    };
    types: string[];
    address_components: Array<{
      long_name: string;
      short_name: string;
      types: string[];
    }>;
  }>;
  error_message?: string;
}

async function queryGoogleGeocoding(
  query: string,
  opts: { lang?: string; countryCode?: string }
): Promise<{ results: LocationResult[]; status: LocationProviderStatus }> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return {
      results: [],
      status: {
        provider: "Google Geocoding",
        status: "SKIPPED",
        resultCount: 0,
        note: "Optional server-side GOOGLE_MAPS_API_KEY not configured; using open providers.",
      },
    };
  }

  const params = new URLSearchParams({
    address: query,
    key: apiKey,
  });
  if (opts.lang) params.set("language", opts.lang);
  if (opts.countryCode) params.set("region", opts.countryCode.toLowerCase());

  try {
    const res = await fetchWithTimeout(
      `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
      {},
      8000
    );
    if (!res.ok) {
      return {
        results: [],
        status: {
          provider: "Google Geocoding",
          status: "UNAVAILABLE",
          resultCount: 0,
          note: `HTTP ${res.status}`,
        },
      };
    }
    const raw = (await res.json()) as GoogleGeocodeResponse;
    if (raw.status === "OVER_QUERY_LIMIT") {
      return {
        results: [],
        status: {
          provider: "Google Geocoding",
          status: "RATE_LIMITED",
          resultCount: 0,
          note: raw.error_message || "Quota exceeded",
        },
      };
    }
    if (raw.status !== "OK" && raw.status !== "ZERO_RESULTS") {
      return {
        results: [],
        status: {
          provider: "Google Geocoding",
          status: "UNAVAILABLE",
          resultCount: 0,
          note: raw.error_message || raw.status,
        },
      };
    }

    const results: LocationResult[] = (raw.results ?? []).slice(0, 6).map((item) => {
      const comp = (t: string) =>
        item.address_components.find((c) => c.types.includes(t));
      const locType = item.geometry.location_type;
      let precision: LocationPrecision = "APPROXIMATE";
      if (locType === "ROOFTOP") precision = "EXACT_ADDRESS";
      else if (locType === "RANGE_INTERPOLATED") precision = "STREET_ROAD";
      else if (item.types.includes("postal_code")) precision = "POSTAL_CODE";
      else if (item.types.includes("route")) precision = "STREET_ROAD";
      else if (item.types.includes("sublocality") || item.types.includes("neighborhood")) {
        precision = "LOCALITY_NEIGHBOURHOOD";
      } else if (item.types.includes("locality") && locType === "GEOMETRIC_CENTER") {
        precision = "VILLAGE_CENTROID";
      } else if (item.types.some((t) => t.startsWith("administrative_area_level"))) {
        precision = "ADMINISTRATIVE";
      }

      const pMeta = PRECISION_META[precision];
      const lat = item.geometry.location.lat;
      const lng = item.geometry.location.lng;

      return {
        id: `google-${item.place_id}`,
        name: comp("route")?.long_name || comp("sublocality_level_1")?.long_name || comp("locality")?.long_name || item.formatted_address.split(",")[0],
        displayName: item.formatted_address,
        formattedAddress: item.formatted_address,
        houseNumber: comp("street_number")?.long_name,
        road: comp("route")?.long_name,
        locality: comp("sublocality_level_1")?.long_name || comp("locality")?.long_name,
        mandal: comp("administrative_area_level_3")?.long_name,
        district: comp("administrative_area_level_2")?.long_name,
        state: comp("administrative_area_level_1")?.long_name,
        country: comp("country")?.long_name,
        countryCode: comp("country")?.short_name,
        postalCode: comp("postal_code")?.long_name,
        lat,
        lng,
        type: item.types[0],
        precision,
        precisionLabel: pMeta.label,
        uncertaintyRadiusMeters: pMeta.radiusM,
        source: "Google Geocoding",
        externalUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      };
    });

    return {
      results,
      status: {
        provider: "Google Geocoding",
        status: "LIVE",
        resultCount: results.length,
      },
    };
  } catch (err) {
    return {
      results: [],
      status: {
        provider: "Google Geocoding",
        status: "UNAVAILABLE",
        resultCount: 0,
        note: err instanceof Error ? err.message : "Request failed",
      },
    };
  }
}

interface IndiaPostResponse {
  Status: string;
  Message?: string;
  PostOffice?: Array<{
    Name: string;
    BranchType?: string;
    DeliveryStatus?: string;
    Block?: string;
    Division?: string;
    District: string;
    State: string;
    Country: string;
    Pincode: string;
  }> | null;
}

async function queryIndiaPinCode(
  pin: string
): Promise<{ results: LocationResult[]; status: LocationProviderStatus }> {
  try {
    const res = await fetchWithTimeout(
      `${INDIA_POST_BASE}${encodeURIComponent(pin)}`,
      { headers: { "User-Agent": USER_AGENT } },
      8000
    );
    if (!res.ok) {
      return {
        results: [],
        status: {
          provider: "India Post PIN API",
          status: "UNAVAILABLE",
          resultCount: 0,
          note: `HTTP ${res.status}`,
        },
      };
    }
    const raw = (await res.json()) as IndiaPostResponse[];
    const offices = raw?.[0]?.Status === "Success" ? raw[0].PostOffice ?? [] : [];
    if (offices.length === 0) {
      return {
        results: [],
        status: {
          provider: "India Post PIN API",
          status: "LIVE",
          resultCount: 0,
          note: `No official post office record found for PIN ${pin}.`,
        },
      };
    }

    // Resolve the PIN centroid first via Nominatim so we never fabricate coordinates
    const pinGeo = await queryNominatim(`${pin} India`, { countryCode: "in", limit: 1 });
    const pinCenter = pinGeo.results[0];

    // Geocode up to 3 post office villages/localities to give exact verified village coordinates when present
    const resolved: LocationResult[] = [];
    const subset = offices.slice(0, 5);
    const geoChecks = await Promise.all(
      subset.map(async (po) => {
        const cleanBlock = po.Block && po.Block !== "NA" ? po.Block : undefined;
        const specificQuery = buildFormattedAddress([po.Name, cleanBlock, po.District, po.State, "India"]);
        const specific = await queryNominatim(specificQuery, { countryCode: "in", limit: 1 });
        return { po, cleanBlock, hit: specific.results[0] ?? null };
      })
    );

    for (const { po, cleanBlock, hit } of geoChecks) {
      const target = hit ?? pinCenter;
      if (!target) continue;
      const usedPinFallback = !hit;
      const precision: LocationPrecision = usedPinFallback ? "POSTAL_CODE" : hit.precision === "EXACT_ADDRESS" ? "EXACT_ADDRESS" : "VILLAGE_CENTROID";
      const pMeta = PRECISION_META[precision];
      const formatted = buildFormattedAddress([
        po.Name,
        cleanBlock ? `${cleanBlock} Mandal/Block` : undefined,
        `${po.District} District`,
        po.State,
        po.Pincode,
        po.Country || "India",
      ]);

      resolved.push({
        id: `inpin-${po.Pincode}-${po.Name.toLowerCase().replace(/\s+/g, "-")}`,
        name: po.Name,
        displayName: formatted,
        formattedAddress: formatted,
        locality: po.Name,
        mandal: cleanBlock,
        district: po.District,
        state: po.State,
        country: po.Country || "India",
        countryCode: "IN",
        postalCode: po.Pincode,
        lat: target.lat,
        lng: target.lng,
        boundingBox: target.boundingBox,
        category: "postal",
        type: po.BranchType || "Post Office",
        precision,
        precisionLabel: usedPinFallback ? "PIN Code Centroid (Village Match Approx.)" : `${pMeta.label} · India Post`,
        uncertaintyRadiusMeters: usedPinFallback ? PRECISION_META.POSTAL_CODE.radiusM : PRECISION_META.VILLAGE_CENTROID.radiusM,
        source: "India Post + OpenStreetMap",
        postOfficeMeta: {
          officeName: po.Name,
          branchType: po.BranchType,
          deliveryStatus: po.DeliveryStatus,
        },
        limitationNote: usedPinFallback
          ? `Exact boundary for "${po.Name}" was not found in OpenStreetMap; showing verified PIN ${po.Pincode} centroid.`
          : undefined,
        externalUrl: `https://www.openstreetmap.org/?mlat=${target.lat}&mlon=${target.lng}#map=16/${target.lat}/${target.lng}`,
      });
    }

    return {
      results: resolved,
      status: {
        provider: "India Post PIN API",
        status: "LIVE",
        resultCount: resolved.length,
        note: `${offices.length} official post office(s) registered under PIN ${pin}.`,
      },
    };
  } catch (err) {
    return {
      results: [],
      status: {
        provider: "India Post PIN API",
        status: "UNAVAILABLE",
        resultCount: 0,
        note: err instanceof Error ? err.message : "PIN API unreachable",
      },
    };
  }
}

export async function reverseGeocode(lat: number, lng: number, lang?: string): Promise<LocationResult | null> {
  const cacheKey = `rev:${lat.toFixed(5)}:${lng.toFixed(5)}:${lang || "en"}`;
  const cached = getCached<LocationResult | null>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetchWithTimeout(
      `${NOMINATIM_BASE}/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat}&lon=${lng}`,
      {
        headers: {
          "User-Agent": USER_AGENT,
          "Accept-Language": lang ? `${lang},en;q=0.8` : "en",
        },
      },
      8000
    );
    if (!res.ok) return null;
    const item = (await res.json()) as NominatimItem & { error?: string };
    if (item.error || !item.display_name) return null;

    const addr = item.address ?? {};
    const h = extractIndianHierarchy(addr);
    const precision = classifyNominatimPrecision(item.class, item.type, item.addresstype, addr);
    const pMeta = PRECISION_META[precision];
    const result: LocationResult = {
      id: `rev-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      name: item.name?.trim() || h.road || h.locality || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      displayName: item.display_name,
      formattedAddress: item.display_name,
      houseNumber: h.houseNumber,
      road: h.road,
      locality: h.locality,
      mandal: h.mandal,
      district: h.district,
      state: h.state,
      country: h.country,
      countryCode: h.countryCode,
      postalCode: h.postalCode,
      lat,
      lng,
      category: item.class,
      type: item.addresstype || item.type,
      precision,
      precisionLabel: pMeta.label,
      uncertaintyRadiusMeters: pMeta.radiusM,
      source: "OpenStreetMap Nominatim",
      externalUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`,
    };
    setCached(cacheKey, result, 15 * 60 * 1000);
    return result;
  } catch {
    return null;
  }
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function scoreResult(r: LocationResult, queryLower: string, isPurePin = false): number {
  let score = PRECISION_META[r.precision].rank;
  const nameL = r.name.toLowerCase();
  const fullL = r.formattedAddress.toLowerCase();
  if (nameL === queryLower) score += 26;
  else if (nameL.startsWith(queryLower)) score += 16;
  else if (fullL.includes(queryLower)) score += 8;
  // Reward richer administrative metadata (crucial for rural India: Mandal/District/PIN)
  if (r.mandal) score += 5;
  if (r.district) score += 4;
  if (r.postalCode) score += 4;
  if (r.source === "Google Geocoding") score += 6;
  if (r.source === "India Post + OpenStreetMap") score += isPurePin ? 45 : 14;
  return score;
}

function deduplicateResults(
  items: LocationResult[],
  queryLower: string,
  isPurePin = false
): LocationResult[] {
  const sorted = [...items].sort(
    (a, b) => scoreResult(b, queryLower, isPurePin) - scoreResult(a, queryLower, isPurePin)
  );
  const kept: LocationResult[] = [];
  for (const cand of sorted) {
    const isDup = kept.some((k) => {
      const sameName = k.name.toLowerCase() === cand.name.toLowerCase();
      const close = haversineMeters(k.lat, k.lng, cand.lat, cand.lng) < 160;
      const veryCloseSameType =
        haversineMeters(k.lat, k.lng, cand.lat, cand.lng) < 40 && k.precision === cand.precision;
      return (sameName && close) || veryCloseSameType;
    });
    if (!isDup) kept.push(cand);
  }
  return kept;
}

export async function searchGlobalLocations(
  query: string,
  opts: { lang?: string; countryCode?: string; limit?: number } = {}
): Promise<LocationSearchResponse> {
  const cleanQuery = query.trim();
  const cacheKey = `locsearch:${cleanQuery.toLowerCase()}:${opts.lang ?? ""}:${opts.countryCode ?? ""}`;
  const cached = getCached<LocationSearchResponse>(cacheKey);
  if (cached) return cached;

  const fetchedAt = new Date().toISOString();
  const providersStatus: LocationProviderStatus[] = [];

  // 1. Direct geographic coordinates lookup
  const coords = parseCoordinates(cleanQuery);
  if (coords) {
    const rev = await reverseGeocode(coords.lat, coords.lng, opts.lang);
    const coordResult: LocationResult = rev
      ? {
          ...rev,
          id: `coord-${coords.lat.toFixed(6)}-${coords.lng.toFixed(6)}`,
          precision: "COORDINATES",
          precisionLabel: "Exact Coordinates (Reverse-Geocoded)",
          uncertaintyRadiusMeters: 15,
          source: "Direct Coordinates",
        }
      : {
          id: `coord-${coords.lat.toFixed(6)}-${coords.lng.toFixed(6)}`,
          name: `${coords.lat.toFixed(5)}°, ${coords.lng.toFixed(5)}°`,
          displayName: `Geographic Coordinates: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
          formattedAddress: `${coords.lat.toFixed(6)}°, ${coords.lng.toFixed(6)}°`,
          lat: coords.lat,
          lng: coords.lng,
          precision: "COORDINATES",
          precisionLabel: "Exact Coordinates",
          uncertaintyRadiusMeters: 15,
          source: "Direct Coordinates",
          limitationNote: "Coordinates plotted precisely; no street/village address record found at this exact point.",
          externalUrl: `https://www.openstreetmap.org/?mlat=${coords.lat}&mlon=${coords.lng}#map=17/${coords.lat}/${coords.lng}`,
        };

    const response: LocationSearchResponse = {
      query: cleanQuery,
      results: [coordResult],
      providersUsed: rev ? ["Direct Coordinates", "OpenStreetMap Nominatim"] : ["Direct Coordinates"],
      providersStatus: [
        { provider: "Coordinate Parser", status: "LIVE", resultCount: 1 },
        {
          provider: "OpenStreetMap Nominatim",
          status: rev ? "LIVE" : "UNAVAILABLE",
          resultCount: rev ? 1 : 0,
        },
      ],
      detectedCoordinates: coords,
      fetchedAt,
    };
    setCached(cacheKey, response, 10 * 60 * 1000);
    return response;
  }

  // 2. Detect Indian 6-digit PIN code
  const pinCode = extractIndianPinCode(cleanQuery);
  const isPurePin = Boolean(pinCode && /^\d{6}$/.test(cleanQuery));

  const tasks: Array<Promise<{ results: LocationResult[]; status: LocationProviderStatus }>> = [
    queryGoogleGeocoding(cleanQuery, opts),
    queryNominatim(isPurePin ? `${pinCode} India` : cleanQuery, {
      ...opts,
      countryCode: isPurePin ? "in" : opts.countryCode,
      limit: opts.limit ?? 10,
    }),
    queryPhoton(isPurePin ? `${pinCode} India` : cleanQuery, {
      ...opts,
      countryCode: isPurePin ? "in" : opts.countryCode,
      limit: opts.limit ?? 8,
    }),
  ];

  if (pinCode) {
    tasks.push(queryIndiaPinCode(pinCode));
  }

  const settled = await Promise.all(tasks);
  let combined: LocationResult[] = [];
  const providersUsed: string[] = [];

  for (const out of settled) {
    providersStatus.push(out.status);
    if (out.results.length > 0) {
      providersUsed.push(out.status.provider);
      combined = combined.concat(out.results);
    }
  }

  const deduped = deduplicateResults(combined, cleanQuery.toLowerCase(), isPurePin).slice(0, opts.limit ?? 14);

  let limitationNote: string | undefined;
  const hasStreetOrExact = deduped.some(
    (r) => r.precision === "EXACT_ADDRESS" || r.precision === "STREET_ROAD" || r.precision === "LANDMARK_BUILDING"
  );
  const looksLikeStreetQuery = /\b(street|road|rd|lane|ln|avenue|ave|colony|nagar|marg|bazaar|cross|main|plot|door|house)\b/i.test(
    cleanQuery
  );

  if (deduped.length === 0) {
    limitationNote =
      "No verified mapping match was returned. Try checking spelling, adding the Mandal/District/State (e.g. 'Village, Mandal, Andhra Pradesh'), or searching a 6-digit PIN code or raw coordinates.";
  } else if (looksLikeStreetQuery && !hasStreetOrExact) {
    limitationNote =
      "The exact street or building was not found in open mapping databases. Showing the closest verified locality, village, or administrative match instead — consider adding a server-side GOOGLE_MAPS_API_KEY for enhanced rooftop coverage.";
  }

  const response: LocationSearchResponse = {
    query: cleanQuery,
    results: deduped,
    providersUsed: Array.from(new Set(providersUsed)),
    providersStatus,
    detectedPinCode: pinCode ?? undefined,
    limitationNote,
    fetchedAt,
  };

  if (deduped.length > 0) {
    setCached(cacheKey, response, 15 * 60 * 1000);
  }
  return response;
}
