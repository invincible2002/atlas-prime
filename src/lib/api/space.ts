import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import type {
  ApiEnvelope,
  IssTelemetry,
  SatelliteCatalogEntry,
  SpaceLaunch,
  SpaceWeatherSummary,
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

export async function getIssOrbitTrack(): Promise<ApiEnvelope<Array<Array<[number, number]>>>> {
  const cacheKey = "space:iss-track-v1";
  const cached = getCached<ApiEnvelope<Array<Array<[number, number]>>>>(cacheKey);
  if (cached) return cached;

  try {
    const nowSec = Math.floor(Date.now() / 1000);
    // 20 points spaced 5 minutes apart: 15m past -> 80m future (~full 95m orbital period)
    const batch1 = Array.from({ length: 10 }, (_, i) => nowSec - 900 + i * 300);
    const batch2 = Array.from({ length: 10 }, (_, i) => nowSec + 2100 + i * 300);

    const [r1, r2] = await Promise.all([
      fetchJsonWithTimeout<WhereTheIssRaw[]>(
        `https://api.wheretheiss.at/v1/satellites/25544/positions?timestamps=${batch1.join(",")}&units=kilometers`,
        {},
        7000
      ),
      fetchJsonWithTimeout<WhereTheIssRaw[]>(
        `https://api.wheretheiss.at/v1/satellites/25544/positions?timestamps=${batch2.join(",")}&units=kilometers`,
        {},
        7000
      ),
    ]);

    const pts = [...(Array.isArray(r1) ? r1 : []), ...(Array.isArray(r2) ? r2 : [])]
      .sort((a, b) => a.timestamp - b.timestamp)
      .map((p): [number, number] => [p.longitude, p.latitude]);

    // Split line segments at antimeridian crossings (±180°) to prevent horizontal wrap streaks
    const segments: Array<Array<[number, number]>> = [];
    if (pts.length > 0) {
      let current: Array<[number, number]> = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - pts[i - 1][0]) > 180) {
          if (current.length >= 2) segments.push(current);
          current = [pts[i]];
        } else {
          current.push(pts[i]);
        }
      }
      if (current.length >= 2) segments.push(current);
    }

    const envelope: ApiEnvelope<Array<Array<[number, number]>>> = {
      data: segments,
      meta: {
        status: segments.length > 0 ? "LIVE" : "UNAVAILABLE",
        source: "WhereTheISS Ephemeris Track",
        sourceUrl: "https://wheretheiss.at",
        fetchedAt: new Date().toISOString(),
        note: "Predicted 95-minute ISS orbital ground track (antimeridian-split).",
      },
    };
    if (segments.length > 0) {
      setCached(cacheKey, envelope, 5 * 60 * 1000);
    }
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "WhereTheISS Ephemeris Track",
        sourceUrl: "https://wheretheiss.at",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Predicted orbital track unavailable.",
      },
    };
  }
}

function classifyKp(kp: number | null): { level: string; aurora: string } {
  if (kp === null) return { level: "Unavailable", aurora: "No live reading" };
  if (kp >= 9) return { level: "G5 Extreme", aurora: "Possible down to 40° lat" };
  if (kp >= 8) return { level: "G4 Severe", aurora: "Possible down to 45° lat" };
  if (kp >= 7) return { level: "G3 Strong", aurora: "Possible down to 50° lat" };
  if (kp >= 6) return { level: "G2 Moderate", aurora: "High-lat + northern Europe/US" };
  if (kp >= 5) return { level: "G1 Minor Storm", aurora: "High latitudes active" };
  if (kp >= 4) return { level: "Unsettled", aurora: "Polar ovals brightening" };
  return { level: "G0 Quiet", aurora: "Polar regions only" };
}

export async function getSpaceWeather(): Promise<ApiEnvelope<SpaceWeatherSummary | null>> {
  const cacheKey = "space:weather-noaa-v1";
  const cached = getCached<ApiEnvelope<SpaceWeatherSummary | null>>(cacheKey);
  if (cached) return cached;

  try {
    const [kpRaw, windRaw, fluxRaw] = await Promise.all([
      fetchJsonWithTimeout<Array<{ time_tag?: string; kp_index?: number; estimated_kp?: number }>>(
        "https://services.swpc.noaa.gov/json/planetary_k_index_1m.json",
        { cache: "no-store" },
        7000
      ).catch(() => null),
      fetchJsonWithTimeout<
        Array<{ proton_speed?: number; time_tag?: string }> | { WindSpeed?: string; TimeStamp?: string }
      >("https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json", { cache: "no-store" }, 7000).catch(
        () => null
      ),
      fetchJsonWithTimeout<
        Array<{ flux?: number; time_tag?: string }> | { Flux?: string; TimeStamp?: string }
      >("https://services.swpc.noaa.gov/products/summary/10cm-flux.json", { cache: "no-store" }, 7000).catch(() => null),
    ]);

    const latestKp = Array.isArray(kpRaw) && kpRaw.length > 0 ? kpRaw[kpRaw.length - 1] : null;
    const kpIndex = typeof latestKp?.kp_index === "number" ? latestKp.kp_index : null;
    const estimatedKp = typeof latestKp?.estimated_kp === "number" ? latestKp.estimated_kp : null;

    const windItem = Array.isArray(windRaw) ? windRaw[0] : windRaw;
    const solarWindKms =
      windItem && "proton_speed" in windItem && typeof windItem.proton_speed === "number"
        ? windItem.proton_speed
        : windItem && "WindSpeed" in windItem && Number.isFinite(Number(windItem.WindSpeed))
          ? Number(windItem.WindSpeed)
          : null;

    const fluxItem = Array.isArray(fluxRaw) ? fluxRaw[0] : fluxRaw;
    const solarFluxSfu =
      fluxItem && "flux" in fluxItem && typeof fluxItem.flux === "number"
        ? fluxItem.flux
        : fluxItem && "Flux" in fluxItem && Number.isFinite(Number(fluxItem.Flux))
          ? Number(fluxItem.Flux)
          : null;

    const hasAny = kpIndex !== null || solarWindKms !== null || solarFluxSfu !== null;
    const cls = classifyKp(estimatedKp ?? kpIndex);

    const summary: SpaceWeatherSummary | null = hasAny
      ? {
          kpIndex,
          estimatedKp,
          geomagneticLevel: cls.level,
          auroraOutlook: cls.aurora,
          solarWindKms,
          solarFluxSfu,
          updatedAt:
            latestKp?.time_tag ||
            (windItem && "time_tag" in windItem && windItem.time_tag) ||
            new Date().toISOString(),
        }
      : null;

    const envelope: ApiEnvelope<SpaceWeatherSummary | null> = {
      data: summary,
      meta: {
        status: hasAny ? "LIVE" : "UNAVAILABLE",
        source: "NOAA SWPC Space Weather",
        sourceUrl: "https://www.swpc.noaa.gov",
        fetchedAt: new Date().toISOString(),
        note: hasAny
          ? "Real-time planetary Kp index, solar wind speed, and F10.7cm solar flux."
          : "NOAA SWPC telemetry temporarily unavailable.",
      },
    };
    if (hasAny) {
      setCached(cacheKey, envelope, 20 * 1000);
    }
    return envelope;
  } catch (err) {
    return {
      data: null,
      meta: {
        status: "UNAVAILABLE",
        source: "NOAA SWPC Space Weather",
        sourceUrl: "https://www.swpc.noaa.gov",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Space weather feed unreachable.",
      },
    };
  }
}

