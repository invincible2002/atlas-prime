import { NextRequest, NextResponse } from "next/server";
import { getGlobalNews, getNaturalEvents } from "@/lib/api/news";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") ?? "All";
  const query = searchParams.get("q") ?? "";
  const region = searchParams.get("region") ?? "All";
  const source = searchParams.get("source") ?? "All";
  const type = searchParams.get("type") ?? "all";
  const forceFresh = searchParams.get("fresh") === "1";

  if (type === "events") {
    const events = await getNaturalEvents(50, forceFresh);
    return NextResponse.json(events, { headers: NO_STORE_HEADERS });
  }

  if (type === "news") {
    const news = await getGlobalNews(category, query, forceFresh, region, source);
    return NextResponse.json(news, { headers: NO_STORE_HEADERS });
  }

  const [news, events] = await Promise.all([
    getGlobalNews(category, query, forceFresh, region, source),
    getNaturalEvents(40, forceFresh),
  ]);

  return NextResponse.json({ news, events }, { headers: NO_STORE_HEADERS });
}
