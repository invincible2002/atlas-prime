import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { searchGlobalLocations } from "@/lib/api/location";
import { checkRateLimit, rateLimitHeaders } from "@/lib/api/rateLimit";

const schema = z.object({
  q: z.string().min(2).max(200),
  lang: z.string().max(10).optional(),
  country: z.string().max(2).optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(req, "location-search", 45, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a few seconds before searching again." },
      { status: 429, headers: rateLimitHeaders(rl) }
    );
  }

  const { searchParams } = new URL(req.url);
  const parsed = schema.safeParse({
    q: searchParams.get("q") ?? "",
    lang: searchParams.get("lang") || undefined,
    country: searchParams.get("country") || undefined,
    limit: searchParams.get("limit") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a search query `q` between 2 and 200 characters." },
      { status: 400, headers: rateLimitHeaders(rl) }
    );
  }

  const result = await searchGlobalLocations(parsed.data.q, {
    lang: parsed.data.lang,
    countryCode: parsed.data.country,
    limit: parsed.data.limit,
  });

  return NextResponse.json(result, { headers: rateLimitHeaders(rl) });
}
