import { NextResponse } from "next/server";
import {
  formatPlanetDate,
  MAP_TILE_SOURCES,
  type MapsMetaResponse,
} from "@/lib/maps/config";

export const revalidate = 3600;

export async function GET() {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(MAP_TILE_SOURCES.openFreeMapPlanetJson, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      const payload: MapsMetaResponse = {
        osmVectorSnapshot: null,
        openFreeMapVersion: null,
        planetMaxZoom: null,
        imagerySource: "Esri World Imagery (Vantor, Earthstar Geographics)",
        streetsSource: "Esri World Street Map v11.5 / OpenStreetMap",
        status: "UNAVAILABLE",
        checkedAt,
      };
      return NextResponse.json(payload, { status: 200 });
    }

    const json = (await res.json()) as {
      version?: string;
      maxzoom?: number;
      tiles?: string[];
    };

    const snapshot = formatPlanetDate(json.tiles?.[0]);
    const payload: MapsMetaResponse = {
      osmVectorSnapshot: snapshot,
      openFreeMapVersion: json.version ?? null,
      planetMaxZoom: typeof json.maxzoom === "number" ? json.maxzoom : null,
      imagerySource: "Esri World Imagery (Vantor, Earthstar Geographics)",
      streetsSource: "OpenFreeMap Vector Planet (Weekly OSM)",
      status: snapshot ? "LIVE" : "UNAVAILABLE",
      checkedAt,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    const payload: MapsMetaResponse = {
      osmVectorSnapshot: null,
      openFreeMapVersion: null,
      planetMaxZoom: null,
      imagerySource: "Esri World Imagery (Vantor, Earthstar Geographics)",
      streetsSource: "Esri World Street Map v11.5 / OpenStreetMap",
      status: "UNAVAILABLE",
      checkedAt,
    };
    return NextResponse.json(payload, { status: 200 });
  }
}
