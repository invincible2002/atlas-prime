import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { reverseGeocode } from "@/lib/api/location";

const schema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  lang: z.string().max(10).optional(),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const parsed = schema.safeParse({
    lat: searchParams.get("lat"),
    lng: searchParams.get("lng"),
    lang: searchParams.get("lang") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid lat/lng coordinates." }, { status: 400 });
  }

  const result = await reverseGeocode(parsed.data.lat, parsed.data.lng, parsed.data.lang);
  if (!result) {
    return NextResponse.json(
      {
        data: null,
        note: "No verified address record found at these exact coordinates.",
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ data: result });
}
