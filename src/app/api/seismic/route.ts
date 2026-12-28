import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEarthquakes } from "@/lib/api/seismic";

const schema = z.object({
  mag: z.enum(["all", "1.0", "2.5", "4.5", "significant"]).optional(),
  period: z.enum(["hour", "day", "week", "month"]).optional(),
  fresh: z.enum(["0", "1"]).optional(),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const parsed = schema.safeParse({
    mag: searchParams.get("mag") || undefined,
    period: searchParams.get("period") || undefined,
    fresh: searchParams.get("fresh") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid seismic filter parameters" }, { status: 400 });
  }

  const envelope = await getEarthquakes(
    parsed.data.mag ?? "2.5",
    parsed.data.period ?? "day",
    parsed.data.fresh === "1"
  );
  return NextResponse.json(envelope, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
