import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import type {
  ApiEnvelope,
  IssTelemetry,
  SatelliteCatalogEntry,
  SpaceLaunch,
} from "@/types";

interface WhereTheIssRaw {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  altitude: number;
  velocity: number;
  visibility: string;
  footprint: number;
  timestamp: number;
  solar_lat: number;
  solar_lon: number;
}

export async function getIssTelemetry(): Promise<ApiEnvelope<IssTelemetry | null>> {
  const cacheKey = "space:iss";
  const cached = getCached<ApiEnvelope<IssTelemetry | null>>(cacheKey);
  if (cached) return cached;

  try {
    const raw = await fetchJsonWithTimeout<WhereTheIssRaw>(
      "https://api.wheretheiss.at/v1/satellites/25544",
      {},
      7000
    );
    const data: IssTelemetry = {
      id: raw.id,
      name: "International Space Station (ISS)",
      latitude: raw.latitude,
      longitude: raw.longitude,
      altitudeKm: raw.altitude,
      velocityKmh: raw.velocity,
      visibility: raw.visibility,
      footprintKm: raw.footprint,
      timestamp: raw.timestamp,
      solarLat: raw.solar_lat,
      solarLon: raw.solar_lon,
    };
    const envelope: ApiEnvelope<IssTelemetry | null> = {
      data,
      meta: {
        status: "LIVE",
        source: "WhereTheISS Public Telemetry",
        sourceUrl: "https://wheretheiss.at",
        fetchedAt: new Date().toISOString(),
        note: "Public orbital ephemeris snapshot (refreshed ~15s).",
      },
    };
    setCached(cacheKey, envelope, 15 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: null,
      meta: {
        status: "UNAVAILABLE",
        source: "WhereTheISS Public Telemetry",
        sourceUrl: "https://wheretheiss.at",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Live ISS telemetry unavailable.",
      },
    };
  }
}

interface CelesTrakRaw {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  NORAD_CAT_ID: number;
  EPOCH: string;
  MEAN_MOTION: number;
  ECCENTRICITY: number;
  INCLINATION: number;
}

function estimateAltitudeKm(meanMotionRevPerDay: number): number {
  if (!meanMotionRevPerDay || meanMotionRevPerDay <= 0) return 0;
  // Kepler's 3rd law around Earth: mu = 398600.4418 km^3/s^2, R_earth = 6371 km
  const nRadPerSec = (meanMotionRevPerDay * 2 * Math.PI) / 86400;
  const semiMajorKm = Math.cbrt(398600.4418 / (nRadPerSec * nRadPerSec));
  return Math.max(0, Math.round(semiMajorKm - 6371));
}

export async function getSatelliteCatalog(
  group = "stations"
): Promise<ApiEnvelope<SatelliteCatalogEntry[]>> {
  const safeGroup = ["stations", "weather", "science", "gps-ops", "visual"].includes(group)
    ? group
    : "stations";
  const cacheKey = `space:catalog:${safeGroup}`;
  const cached = getCached<ApiEnvelope<SatelliteCatalogEntry[]>>(cacheKey);
  if (cached) return cached;

  try {
    const raw = await fetchJsonWithTimeout<CelesTrakRaw[]>(
      `https://celestrak.org/NORAD/elements/gp.php?GROUP=${safeGroup}&FORMAT=json`,
      {},
      9000
    );
    const items: SatelliteCatalogEntry[] = raw.slice(0, 60).map((s) => ({
      name: s.OBJECT_NAME.trim(),
      noradId: s.NORAD_CAT_ID,
      objectId: s.OBJECT_ID,
      epoch: s.EPOCH,
      meanMotion: Number(s.MEAN_MOTION.toFixed(4)),
      eccentricity: Number(s.ECCENTRICITY.toFixed(6)),
      inclinationDeg: Number(s.INCLINATION.toFixed(2)),
      periodMinutes: s.MEAN_MOTION > 0 ? Number((1440 / s.MEAN_MOTION).toFixed(1)) : 0,
      approxAltitudeKm: estimateAltitudeKm(s.MEAN_MOTION),
      group: safeGroup,
    }));

    const envelope: ApiEnvelope<SatelliteCatalogEntry[]> = {
      data: items,
      meta: {
        status: "LIVE",
        source: `CelesTrak GP (${safeGroup})`,
        sourceUrl: "https://celestrak.org",
        fetchedAt: new Date().toISOString(),
        note: "Public civil orbital elements (GP JSON). No classified tracking data.",
      },
    };
    setCached(cacheKey, envelope, 30 * 60 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "CelesTrak GP Catalog",
        sourceUrl: "https://celestrak.org",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "CelesTrak catalog unreachable or rate-limited.",
      },
    };
  }
}

interface LaunchLibraryRaw {
  results?: Array<{
    id: string;
    name: string;
    status?: { name?: string };
    net?: string;
    launch_service_provider?: { name?: string };
    rocket?: { configuration?: { full_name?: string; name?: string } };
    mission?: { description?: string };
    pad?: {
      name?: string;
      location?: { name?: string; country_code?: string };
    };
    image?: string | null;
    url?: string;
  }>;
}

export async function getUpcomingLaunches(limit = 10): Promise<ApiEnvelope<SpaceLaunch[]>> {
  const cacheKey = `space:launches:${limit}`;
  const cached = getCached<ApiEnvelope<SpaceLaunch[]>>(cacheKey);
  if (cached) return cached;

  try {
    const raw = await fetchJsonWithTimeout<LaunchLibraryRaw>(
      `https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=${limit}&mode=detailed`,
      {},
      9000
    );
    const items: SpaceLaunch[] = (raw.results ?? []).map((l) => ({
      id: l.id,
      name: l.name,
      status: l.status?.name ?? "Scheduled",
      net: l.net ?? "",
      provider: l.launch_service_provider?.name ?? "Unknown Provider",
      rocket: l.rocket?.configuration?.full_name ?? l.rocket?.configuration?.name ?? "Launch Vehicle",
      missionDescription: l.mission?.description ?? "Mission profile details pending public release.",
      padName: l.pad?.name ?? "Launch Pad",
      locationName: l.pad?.location?.name ?? "Launch Complex",
      countryCode: l.pad?.location?.country_code,
      imageUrl: l.image ?? null,
      url: l.url,
    }));

    const envelope: ApiEnvelope<SpaceLaunch[]> = {
      data: items,
      meta: {
        status: "LIVE",
        source: "Launch Library 2",
        sourceUrl: "https://thespacedevs.com",
        fetchedAt: new Date().toISOString(),
        note: `${items.length} upcoming public orbital missions.`,
      },
    };
    setCached(cacheKey, envelope, 20 * 60 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "Launch Library 2",
        sourceUrl: "https://thespacedevs.com",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Launch schedule API rate-limited or unreachable.",
      },
    };
  }
}
