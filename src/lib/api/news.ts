import { fetchJsonWithTimeout, fetchWithTimeout, getCached, setCached, stripHtml } from "@/lib/api/http";
import type { ApiEnvelope, NaturalEvent, NewsCategory, NewsItem } from "@/types";

interface RssFeedSpec {
  url: string;
  source: string;
  category: Exclude<NewsCategory, "All">;
  region: "Global" | "India";
}

const RSS_FEEDS: RssFeedSpec[] = [
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", source: "BBC World", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/world/asia/rss.xml", source: "BBC Asia", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml", source: "BBC Europe", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml", source: "BBC Middle East", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml", source: "BBC Africa", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/world/latin_america/rss.xml", source: "BBC Latin America", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml", source: "BBC US & Canada", category: "World", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", source: "BBC Science & Env", category: "Environment", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/technology/rss.xml", source: "BBC Technology", category: "Technology", region: "Global" },
  { url: "https://feeds.bbci.co.uk/news/business/rss.xml", source: "BBC Business", category: "Economy", region: "Global" },
  { url: "https://www.nasa.gov/rss/dyn/breaking_news.rss", source: "NASA", category: "Space", region: "Global" },
  { url: "https://feeds.npr.org/1004/rss.xml", source: "NPR World", category: "Politics", region: "Global" },
  { url: "https://feeds.arstechnica.com/arstechnica/science", source: "Ars Technica", category: "Science", region: "Global" },
  { url: "https://rss.dw.com/xml/rss-en-world", source: "DW World", category: "World", region: "Global" },
  { url: "https://www.aljazeera.com/xml/rss/all.xml", source: "Al Jazeera", category: "World", region: "Global" },
  { url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml", source: "UN News", category: "World", region: "Global" },
  { url: "https://www.france24.com/en/rss", source: "France 24", category: "World", region: "Global" },
  { url: "https://www.cbc.ca/webfeed/rss/rss-world", source: "CBC World", category: "World", region: "Global" },
  { url: "https://www.abc.net.au/news/feed/51120/rss.xml", source: "ABC Australia", category: "World", region: "Global" },
  { url: "https://www.africanews.com/feed/rss", source: "Africanews", category: "World", region: "Global" },
  { url: "https://www.thehindu.com/news/national/feeder/default.rss", source: "The Hindu National", category: "World", region: "India" },
  { url: "https://www.thehindu.com/news/national/andhra-pradesh/feeder/default.rss", source: "The Hindu AP", category: "World", region: "India" },
  { url: "https://www.thehindu.com/sci-tech/feeder/default.rss", source: "The Hindu Sci-Tech", category: "Science", region: "India" },
  { url: "https://feeds.feedburner.com/ndtvnews-top-stories", source: "NDTV Top Stories", category: "World", region: "India" },
];

function inferCategory(title: string, fallback: Exclude<NewsCategory, "All">): Exclude<NewsCategory, "All"> {
  const t = title.toLowerCase();
  if (/(cyber|hack|security|defense|defence|military|missile|nato|intelligence|attack)/.test(t)) return "Security";
  if (/(nasa|esa|spacex|orbit|rocket|moon|mars|satellite|telescope|galaxy|asteroid)/.test(t)) return "Space";
  if (/(climate|wildfire|emission|carbon|ocean|glacier|flood|drought|warming|weather|earthquake)/.test(t)) return "Environment";
  if (/(gdp|inflation|market|bank|trade|economy|tariff|currency|stock|recession|oil)/.test(t)) return "Economy";
  if (/(election|parliament|president|minister|senate|summit|treaty|policy|diplomacy|government)/.test(t)) return "Politics";
  if (/(ai|chip|quantum|software|robot|cloud|apple|google|microsoft|tech|cyber)/.test(t)) return "Technology";
  if (/(study|research|genome|physics|biology|scientist|discovery|vaccine|medicine)/.test(t)) return "Science";
  return fallback;
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  return m ? stripHtml(m[1]) : "";
}

function normalizeArticleUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "at_medium", "at_campaign", "ref", "fbclid", "gclid"].forEach(
      (param) => parsed.searchParams.delete(param)
    );
    parsed.hash = "";
    const str = parsed.toString();
    return str.endsWith("/") ? str.slice(0, -1) : str;
  } catch {
    return raw.trim();
  }
}

function parseRssXml(xml: string, spec: RssFeedSpec): NewsItem[] {
  const items: NewsItem[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const maxFutureMs = Date.now() + 10 * 60 * 1000;

  for (let i = 0; i < Math.min(itemMatches.length, 10); i++) {
    const block = itemMatches[i];
    const title = extractTag(block, "title");
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const url = linkMatch ? stripHtml(linkMatch[1]) : "";
    const description = extractTag(block, "description");
    const rawDate =
      extractTag(block, "pubDate") ||
      extractTag(block, "dc:date") ||
      extractTag(block, "published") ||
      extractTag(block, "updated");
    const mediaMatch = block.match(/(?:media:thumbnail|media:content)[^>]+url=["']([^"']+)["']/i);
    const imageUrl = mediaMatch?.[1] ?? null;

    if (!title || !url || !/^https?:\/\//.test(url) || !rawDate) continue;

    const parsedDate = Date.parse(rawDate);
    // Reject unparseable or implausibly future timestamps so feeds never fabricate recency
    if (Number.isNaN(parsedDate) || parsedDate > maxFutureMs) continue;

    items.push({
      id: `${spec.source.toLowerCase().replace(/\s+/g, "-")}-${i}-${Buffer.from(url).toString("base64").slice(0, 10)}`,
      title,
      summary: description.slice(0, 260),
      url,
      source: spec.source,
      category: inferCategory(title, spec.category),
      region: spec.region,
      publishedAt: new Date(parsedDate).toISOString(),
      imageUrl,
    });
  }
  return items;
}

let lastNewsForcedFetchMs = 0;
let lastEonetForcedFetchMs = 0;

export async function getGlobalNews(
  category?: string,
  query?: string,
  forceFresh = false,
  region?: string,
  sourceFilter?: string
): Promise<ApiEnvelope<NewsItem[]>> {
  const cacheKey = "news:rss:all-v3";
  const now = Date.now();
  const canForce = forceFresh && now - lastNewsForcedFetchMs > 15_000;
  let allEnvelope = canForce ? null : getCached<ApiEnvelope<NewsItem[]>>(cacheKey);

  if (!allEnvelope) {
    if (canForce) lastNewsForcedFetchMs = now;
    const results = await Promise.allSettled(
      RSS_FEEDS.map(async (spec) => {
        const res = await fetchWithTimeout(spec.url, { cache: "no-store" }, 7500);
        if (!res.ok) throw new Error(`${spec.source} HTTP ${res.status}`);
        const xml = await res.text();
        return parseRssXml(xml, spec);
      })
    );

    const merged: NewsItem[] = [];
    const seenUrls = new Set<string>();
    const seenTitles = new Set<string>();
    const activeSources: string[] = [];

    results.forEach((r, idx) => {
      if (r.status === "fulfilled" && r.value.length > 0) {
        activeSources.push(RSS_FEEDS[idx].source);
        for (const item of r.value) {
          const canonUrl = normalizeArticleUrl(item.url);
          const canonTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
          if (!seenUrls.has(canonUrl) && !seenTitles.has(canonTitle)) {
            seenUrls.add(canonUrl);
            seenTitles.add(canonTitle);
            merged.push(item);
          }
        }
      }
    });

    merged.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

    allEnvelope = {
      data: merged,
      meta: {
        status: merged.length > 0 ? "LIVE" : "UNAVAILABLE",
        source: activeSources.length > 0 ? activeSources.join(", ") : "Public RSS Feeds",
        fetchedAt: new Date().toISOString(),
        note:
          merged.length > 0
            ? `${merged.length} verified articles from ${activeSources.length}/${RSS_FEEDS.length} live feeds.`
            : "Live news feeds are currently unreachable. No articles fabricated.",
      },
    };
    if (merged.length > 0) {
      // 60s TTL protects RSS publishers during 20-second client polling while staying fresh
      setCached(cacheKey, allEnvelope, 60 * 1000);
    }
  }

  let filtered = allEnvelope.data;
  if (category && category !== "All") {
    filtered = filtered.filter((n) => n.category.toLowerCase() === category.toLowerCase());
  }
  if (region && region !== "All") {
    filtered = filtered.filter((n) => (n.region ?? "Global").toLowerCase() === region.toLowerCase());
  }
  if (sourceFilter && sourceFilter !== "All") {
    filtered = filtered.filter((n) => n.source.toLowerCase() === sourceFilter.toLowerCase());
  }
  if (query && query.trim().length > 0) {
    const q = query.trim().toLowerCase();
    filtered = filtered.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.source.toLowerCase().includes(q)
    );
  }

  return {
    data: filtered,
    meta: allEnvelope.meta,
  };
}

interface EonetResponse {
  events?: Array<{
    id: string;
    title: string;
    closed?: string | null;
    categories?: Array<{ id: string; title: string }>;
    sources?: Array<{ id: string; url: string }>;
    geometry?: Array<{
      date: string;
      type: string;
      coordinates: number[] | number[][] | number[][][];
      magnitudeValue?: number;
      magnitudeUnit?: string;
    }>;
  }>;
}

function extractEonetCoords(
  type: string,
  coordinates: number[] | number[][] | number[][][]
): { lat: number; lng: number } | null {
  if (type === "Point" && Array.isArray(coordinates) && typeof coordinates[0] === "number") {
    const lng = Number(coordinates[0]);
    const lat = Number(coordinates[1]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  if (type === "Polygon" && Array.isArray(coordinates) && Array.isArray(coordinates[0])) {
    const ring = coordinates[0] as number[][];
    let sumLat = 0;
    let sumLng = 0;
    let count = 0;
    for (const pt of ring) {
      if (Array.isArray(pt) && typeof pt[0] === "number" && typeof pt[1] === "number") {
        sumLng += pt[0];
        sumLat += pt[1];
        count += 1;
      }
    }
    if (count === 0) return null;
    const lat = sumLat / count;
    const lng = sumLng / count;
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  if (Array.isArray(coordinates) && Array.isArray(coordinates[0]) && typeof coordinates[0][0] === "number") {
    const pt = coordinates[0] as number[];
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  return null;
}

export async function getNaturalEvents(limit = 40, forceFresh = false): Promise<ApiEnvelope<NaturalEvent[]>> {
  const cacheKey = `eonet:${limit}`;
  const now = Date.now();
  const canForce = forceFresh && now - lastEonetForcedFetchMs > 15_000;
  const cached = canForce ? null : getCached<ApiEnvelope<NaturalEvent[]>>(cacheKey);
  if (cached) return cached;

  try {
    if (canForce) lastEonetForcedFetchMs = now;
    const raw = await fetchJsonWithTimeout<EonetResponse>(
      `https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=${limit}`,
      { cache: "no-store" },
      9000
    );

    const events: NaturalEvent[] = [];
    for (const ev of raw.events ?? []) {
      const geoms = ev.geometry ?? [];
      if (geoms.length === 0) continue;
      const latest = geoms[geoms.length - 1];
      const coords = extractEonetCoords(latest.type, latest.coordinates);
      if (!coords) continue;

      const parsedDate = Date.parse(latest.date);
      events.push({
        id: ev.id,
        title: ev.title,
        category: ev.categories?.[0]?.title ?? "Natural Event",
        sourceUrl: ev.sources?.[0]?.url,
        date: Number.isNaN(parsedDate) ? latest.date : new Date(parsedDate).toISOString(),
        lat: Number(coords.lat.toFixed(4)),
        lng: Number(coords.lng.toFixed(4)),
        magnitudeValue: latest.magnitudeValue ?? null,
        magnitudeUnit: latest.magnitudeUnit ?? null,
        closed: Boolean(ev.closed),
      });
    }

    events.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

    const envelope: ApiEnvelope<NaturalEvent[]> = {
      data: events,
      meta: {
        status: "LIVE",
        source: "NASA EONET v3",
        sourceUrl: "https://eonet.gsfc.nasa.gov",
        fetchedAt: new Date().toISOString(),
        note: `${events.length} active Earth natural events tracked (newest first).`,
      },
    };
    setCached(cacheKey, envelope, 45 * 1000);
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "NASA EONET v3",
        sourceUrl: "https://eonet.gsfc.nasa.gov",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "Failed to fetch NASA EONET events.",
      },
    };
  }
}
