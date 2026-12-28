import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import type { ApiEnvelope, EarthquakeEvent } from "@/types";

interface UsgsGeoJson {
  features?: Array<{
    id: string;
    properties: {
      mag: number | null;
      place: string | null;
      time: number;
      url: string;
      tsunami: number;
      alert: string | null;
      title: string | null;
    };
    geometry: {
      coordinates: [number, number, number]; // [lng, lat, depthKm]
    };
  }>;
}

export type SeismicMag = "all" | "1.0" | "2.5" | "4.5" | "significant";
export type SeismicPeriod = "hour" | "day" | "week" | "month";

let lastQuakeForcedFetchMs = 0;

export async function getEarthquakes(
  mag: SeismicMag = "2.5",
  period: SeismicPeriod = "day",
  forceFresh = false
): Promise<ApiEnvelope<EarthquakeEvent[]>> {
  const safeMag: SeismicMag = ["all", "1.0", "2.5", "4.5", "significant"].includes(mag) ? mag : "2.5";
  const safePeriod: SeismicPeriod = ["hour", "day", "week", "month"].includes(period) ? period : "day";
  const cacheKey = `usgs:${safeMag}:${safePeriod}`;
  const now = Date.now();
  const canForce = forceFresh && now - lastQuakeForcedFetchMs > 15_000;
  const cached = canForce ? null : getCached<ApiEnvelope<EarthquakeEvent[]>>(cacheKey);
  if (cached) return cached;

  const url = `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${safeMag}_${safePeriod}.geojson`;

  try {
    if (canForce) lastQuakeForcedFetchMs = now;
    const raw = await fetchJsonWithTimeout<UsgsGeoJson>(url, { cache: "no-store" }, 9000);
    const items: EarthquakeEvent[] = (raw.features ?? [])
      .map((f): EarthquakeEvent | null => {
        const [lng, lat, depthKm] = f.geometry?.coordinates ?? [NaN, NaN, 0];
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return {
          id: f.id,
          title: f.properties.title ?? `M ${(f.properties.mag ?? 0).toFixed(1)} Earthquake`,
          place: f.properties.place ?? "Unknown location",
          magnitude: Number((f.properties.mag ?? 0).toFixed(1)),
          depthKm: Number((depthKm ?? 0).toFixed(1)),
          lat,
          lng,
          time: new Date(f.properties.time).toISOString(),
          url: f.properties.url,
          tsunami: f.properties.tsunami === 1,
          alert: f.properties.alert ?? null,
        };
      })
      .filter((e): e is EarthquakeEvent => e !== null)
      .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
      .slice(0, 150);

    const envelope: ApiEnvelope<EarthquakeEvent[]> = {
      data: items,
      meta: {
        status: "LIVE",
        source: "USGS Earthquake Hazards Program",
        sourceUrl: "https://earthquake.usgs.gov",
        fetchedAt: new Date().toISOString(),
        note: `${items.length} seismic events (M${safeMag === "all" ? " all" : safeMag}+, past ${safePeriod}, newest first).`,
      },
    };
    setCached(cacheKey, envelope, 20 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "USGS Earthquake Hazards Program",
        sourceUrl: "https://earthquake.usgs.gov",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "USGS seismic feed unreachable.",
      },
    };
  }
}
