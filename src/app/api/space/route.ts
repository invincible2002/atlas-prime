import { NextRequest, NextResponse } from "next/server";
import {
  getIssOrbitTrack,
  getIssTelemetry,
  getSatelliteCatalog,
  getSpaceWeather,
  getUpcomingLaunches,
} from "@/lib/api/space";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const group = searchParams.get("group") ?? "stations";
  const only = searchParams.get("only");

  if (only === "iss") {
    const iss = await getIssTelemetry();
    return NextResponse.json(iss);
  }

  if (only === "weather") {
    const spaceWeather = await getSpaceWeather();
    return NextResponse.json(spaceWeather);
  }

  const [iss, orbitTrack, spaceWeather, catalog, launches] = await Promise.all([
    getIssTelemetry(),
    getIssOrbitTrack(),
    getSpaceWeather(),
    getSatelliteCatalog(group),
    getUpcomingLaunches(10),
  ]);

  return NextResponse.json({ iss, orbitTrack, spaceWeather, catalog, launches });
}
