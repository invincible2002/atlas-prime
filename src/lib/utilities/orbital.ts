import { getSubsolarPoint } from "@/lib/utilities/solar";
import { haversineKm, initialBearingDeg, bearingToCompass } from "@/lib/utilities/geo";

const EARTH_RADIUS_KM = 6371;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Generates an accurate GeoJSON Polygon representing Earth's current night hemisphere
 * (solar terminator) using the real-time subsolar point.
 */
export function getSolarTerminatorGeoJSON(date: Date = new Date()): GeoJSON.Feature<GeoJSON.Polygon> {
  const sub = getSubsolarPoint(date);
  const subLatRad = sub.lat * DEG2RAD;
  const subLng = sub.lng;

  const isNorthernSummer = sub.lat >= 0;
  const points: Array<[number, number]> = [];

  for (let lng = -180; lng <= 180; lng += 3) {
    const hourAngleRad = (lng - subLng) * DEG2RAD;
    const tanDec = Math.tan(subLatRad);
    let termLatDeg: number;
    if (Math.abs(tanDec) < 1e-4) {
      termLatDeg = 0;
    } else {
      termLatDeg = Math.atan(-Math.cos(hourAngleRad) / tanDec) * RAD2DEG;
    }
    termLatDeg = Math.max(-85, Math.min(85, termLatDeg));
    points.push([lng, termLatDeg]);
  }

  // Close the polygon along the dark polar cap (opposite hemisphere from the sun)
  const darkPoleLat = isNorthernSummer ? -85 : 85;
  const ring: Array<[number, number]> = [
    ...points,
    [180, darkPoleLat],
    [-180, darkPoleLat],
    points[0],
  ];

  return {
    type: "Feature",
    properties: {
      subsolarLat: sub.lat,
      subsolarLng: sub.lng,
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

/**
 * Computes the angular radius (radians) of a satellite's horizon visibility footprint.
 * For ISS (~420 km altitude), returns ~0.348 rad (~2,217 km surface radius).
 */
export function getVisibilityHalfAngleRad(altitudeKm: number): number {
  const safeAlt = Math.max(100, Math.min(40_000, altitudeKm));
  return Math.acos(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + safeAlt));
}

export function getVisibilityRadiusKm(altitudeKm: number): number {
  return getVisibilityHalfAngleRad(altitudeKm) * EARTH_RADIUS_KM;
}

/**
 * Generates antimeridian-split LineString segments for a satellite's ground visibility footprint circle.
 */
export function getIssFootprintSegments(
  latDeg: number,
  lngDeg: number,
  altitudeKm: number,
  steps = 96
): Array<Array<[number, number]>> {
  const d = getVisibilityHalfAngleRad(altitudeKm);
  const lat1 = latDeg * DEG2RAD;
  const lng1 = lngDeg * DEG2RAD;

  const raw: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const brng = (i / steps) * 2 * Math.PI;
    const sinLat2 =
      Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng);
    const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
      );

    let normLng = lng2 * RAD2DEG;
    while (normLng > 180) normLng -= 360;
    while (normLng < -180) normLng += 360;
    raw.push([normLng, Math.max(-85, Math.min(85, lat2 * RAD2DEG))]);
  }

  // Split segments across the ±180° antimeridian so MapLibre never stretches horizontal chords
  const segments: Array<Array<[number, number]>> = [];
  let cur: Array<[number, number]> = [];
  for (const pt of raw) {
    if (cur.length > 0 && Math.abs(pt[0] - cur[cur.length - 1][0]) > 180) {
      if (cur.length >= 2) segments.push(cur);
      cur = [pt];
    } else {
      cur.push(pt);
    }
  }
  if (cur.length >= 2) segments.push(cur);
  return segments;
}

export interface PassEstimate {
  minDistanceKm: number;
  estimatedMinutes: number;
  compassDirection: string;
  closestLat: number;
  closestLng: number;
  inLineOfSight: boolean;
}

/**
 * Estimates the closest upcoming approach of the ISS over the next ~95 minutes
 * using the predicted ground-track segments returned by /api/space.
 */
export function estimateNextIssPass(
  userLat: number,
  userLng: number,
  orbitSegments: Array<Array<[number, number]>>,
  altitudeKm = 420
): PassEstimate | null {
  const flat: Array<[number, number]> = orbitSegments.flat();
  if (flat.length < 2) return null;

  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < flat.length; i++) {
    const [lng, lat] = flat[i];
    const dist = haversineKm(userLat, userLng, lat, lng);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }

  const [closestLng, closestLat] = flat[bestIdx];
  const progress = bestIdx / Math.max(1, flat.length - 1);
  const estimatedMinutes = Math.round(progress * 95);
  const bearing = initialBearingDeg(userLat, userLng, closestLat, closestLng);
  const radiusKm = getVisibilityRadiusKm(altitudeKm);

  return {
    minDistanceKm: Math.round(bestDist),
    estimatedMinutes,
    compassDirection: bearingToCompass(bearing),
    closestLat,
    closestLng,
    inLineOfSight: bestDist <= radiusKm,
  };
}
