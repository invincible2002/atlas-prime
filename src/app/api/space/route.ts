import { NextRequest, NextResponse } from "next/server";
import { getIssTelemetry, getSatelliteCatalog, getUpcomingLaunches } from "@/lib/api/space";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const group = searchParams.get("group") ?? "stations";
  const only = searchParams.get("only");

  if (only === "iss") {
    const iss = await getIssTelemetry();
    return NextResponse.json(iss);
  }

  const [iss, catalog, launches] = await Promise.all([
    getIssTelemetry(),
    getSatelliteCatalog(group),
    getUpcomingLaunches(10),
  ]);

  return NextResponse.json({ iss, catalog, launches });
}
