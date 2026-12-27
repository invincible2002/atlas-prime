import { NextResponse } from "next/server";
import { fetchJsonWithTimeout, getCached, setCached } from "@/lib/api/http";
import type { ApiEnvelope, RadarMeta } from "@/types";

interface RainViewerRaw {
  host?: string;
  radar?: {
    past?: Array<{ time: number; path: string }>;
    nowcast?: Array<{ time: number; path: string }>;
  };
}

export async function GET() {
  const cacheKey = "radar:rainviewer";
  const cached = getCached<ApiEnvelope<RadarMeta | null>>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    const raw = await fetchJsonWithTimeout<RainViewerRaw>(
      "https://api.rainviewer.com/public/weather-maps.json",
      {},
      7000
    );
    const meta: RadarMeta = {
      host: raw.host || "https://tilecache.rainviewer.com",
      past: raw.radar?.past ?? [],
      nowcast: raw.radar?.nowcast ?? [],
      fetchedAt: new Date().toISOString(),
    };
    const envelope: ApiEnvelope<RadarMeta | null> = {
      data: meta,
      meta: {
        status: meta.past.length > 0 ? "LIVE" : "UNAVAILABLE",
        source: "RainViewer Public Radar",
        sourceUrl: "https://www.rainviewer.com",
        fetchedAt: meta.fetchedAt,
        note: `${meta.past.length} precipitation radar frames available.`,
      },
    };
    setCached(cacheKey, envelope, 3 * 60 * 1000);
    return NextResponse.json(envelope);
  } catch (err) {
    return NextResponse.json({
      data: null,
      meta: {
        status: "UNAVAILABLE",
        source: "RainViewer Public Radar",
        sourceUrl: "https://www.rainviewer.com",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Radar API unreachable.",
      },
    });
  }
}
