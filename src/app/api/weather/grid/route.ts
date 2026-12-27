import { NextRequest, NextResponse } from "next/server";
import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import type { ApiEnvelope, AtmosphericGrid, AtmosphericGridPoint } from "@/types";

interface OpenMeteoGridRaw {
  latitude: number;
  longitude: number;
  current?: {
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    cloud_cover?: number;
    precipitation?: number;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function linspace(min: number, max: number, count: number): number[] {
  if (count <= 1) return [(min + max) / 2];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => Number((min + i * step).toFixed(2)));
}

export async function GET(req: NextRequest) {
  const bboxParam = req.nextUrl.searchParams.get("bbox");

  let minLat = -60;
  let maxLat = 60;
  let minLng = -150;
  let maxLng = 150;
  let rows = 7;
  let cols = 11;
  let cacheKey = "weather:grid:global-v1";

  if (bboxParam) {
    const parts = bboxParam.split(",").map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      const [w, s, e, n] = parts;
      if (e > w && n > s && e - w < 220) {
        minLng = Math.round(clamp(w, -180, 179));
        maxLng = Math.round(clamp(e, -179, 180));
        minLat = Math.round(clamp(s, -75, 74));
        maxLat = Math.round(clamp(n, -74, 75));
        if (maxLng - minLng >= 4 && maxLat - minLat >= 4) {
          rows = 5;
          cols = 7;
          cacheKey = `weather:grid:${minLng}:${minLat}:${maxLng}:${maxLat}`;
        }
      }
    }
  }

  const cached = getCached<ApiEnvelope<AtmosphericGrid | null>>(cacheKey);
  if (cached) return NextResponse.json(cached);

  const latSteps = linspace(minLat, maxLat, rows);
  const lngSteps = linspace(minLng, maxLng, cols);

  const lats: number[] = [];
  const lngs: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      lats.push(latSteps[r]);
      lngs.push(lngSteps[c]);
    }
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(",")}&longitude=${lngs.join(",")}` +
      `&current=wind_speed_10m,wind_direction_10m,cloud_cover,precipitation&timezone=UTC`;

    const raw = await fetchJsonWithTimeout<OpenMeteoGridRaw[] | OpenMeteoGridRaw>(url, {}, 10000);
    const list = Array.isArray(raw) ? raw : [raw];

    const points: AtmosphericGridPoint[] = lats.map((lat, idx) => {
      const cur = list[idx]?.current;
      return {
        lat,
        lng: lngs[idx],
        windSpeedKmh: typeof cur?.wind_speed_10m === "number" ? cur.wind_speed_10m : 0,
        windDirectionDeg: typeof cur?.wind_direction_10m === "number" ? cur.wind_direction_10m : 0,
        cloudCoverPct: typeof cur?.cloud_cover === "number" ? cur.cloud_cover : 0,
        precipitationMm: typeof cur?.precipitation === "number" ? cur.precipitation : 0,
      };
    });

    const grid: AtmosphericGrid = {
      cols,
      rows,
      minLat,
      maxLat,
      minLng,
      maxLng,
      points,
    };

    const envelope: ApiEnvelope<AtmosphericGrid | null> = {
      data: grid,
      meta: {
        status: points.length > 0 ? "LIVE" : "UNAVAILABLE",
        source: "Open-Meteo Atmospheric Grid",
        sourceUrl: "https://open-meteo.com",
        fetchedAt: new Date().toISOString(),
        note: `${cols}×${rows} real-time wind, cloud cover, and precipitation vectors.`,
      },
    };
    setCached(cacheKey, envelope, 10 * 60 * 1000);
    return NextResponse.json(envelope);
  } catch (err) {
    return NextResponse.json({
      data: null,
      meta: {
        status: "UNAVAILABLE",
        source: "Open-Meteo Atmospheric Grid",
        sourceUrl: "https://open-meteo.com",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Atmospheric grid API unreachable.",
      },
    });
  }
}
