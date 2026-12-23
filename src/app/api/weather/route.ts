import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getWeatherSnapshot, searchLocations } from "@/lib/api/weather";

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  name: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  search: z.string().max(100).optional(),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse(Object.fromEntries(searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid weather query parameters" }, { status: 400 });
  }

  const { lat, lng, name, country, search } = parsed.data;
  if (search) {
    try {
      const results = await searchLocations(search);
      return NextResponse.json({
        data: results,
        meta: {
          status: "LIVE",
          source: "Open-Meteo Geocoding",
          fetchedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      return NextResponse.json(
        {
          data: [],
          meta: {
            status: "UNAVAILABLE",
            source: "Open-Meteo Geocoding",
            fetchedAt: new Date().toISOString(),
            note: err instanceof Error ? err.message : "Geocoding request failed.",
          },
        },
        { status: 502 }
      );
    }
  }

  const targetLat = lat ?? 28.6139;
  const targetLng = lng ?? 77.209;
  const targetName = name ?? "New Delhi";
  const envelope = await getWeatherSnapshot(targetLat, targetLng, targetName, country);
  return NextResponse.json(envelope);
}
