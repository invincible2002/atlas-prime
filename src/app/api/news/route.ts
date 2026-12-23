import { NextRequest, NextResponse } from "next/server";
import { getGlobalNews, getNaturalEvents } from "@/lib/api/news";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") ?? "All";
  const query = searchParams.get("q") ?? "";
  const type = searchParams.get("type") ?? "all";

  if (type === "events") {
    const events = await getNaturalEvents(50);
    return NextResponse.json(events);
  }

  if (type === "news") {
    const news = await getGlobalNews(category, query);
    return NextResponse.json(news);
  }

  const [news, events] = await Promise.all([
    getGlobalNews(category, query),
    getNaturalEvents(40),
  ]);

  return NextResponse.json({ news, events });
}
