import { fetchJsonWithTimeout, fetchWithTimeout, getCached, setCached, stripHtml } from "@/lib/api/http";
import type { ApiEnvelope, NaturalEvent, NewsCategory, NewsItem } from "@/types";

interface RssFeedSpec {
  url: string;
  source: string;
  category: Exclude<NewsCategory, "All">;
}

const RSS_FEEDS: RssFeedSpec[] = [
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", source: "BBC World", category: "World" },
  { url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", source: "BBC Science & Env", category: "Environment" },
  { url: "https://feeds.bbci.co.uk/news/technology/rss.xml", source: "BBC Technology", category: "Technology" },
  { url: "https://feeds.bbci.co.uk/news/business/rss.xml", source: "BBC Business", category: "Economy" },
  { url: "https://www.nasa.gov/rss/dyn/breaking_news.rss", source: "NASA", category: "Space" },
  { url: "https://feeds.npr.org/1004/rss.xml", source: "NPR World", category: "Politics" },
  { url: "https://feeds.arstechnica.com/arstechnica/science", source: "Ars Technica", category: "Science" },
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

function parseRssXml(xml: string, spec: RssFeedSpec): NewsItem[] {
  const items: NewsItem[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  for (let i = 0; i < Math.min(itemMatches.length, 10); i++) {
    const block = itemMatches[i];
    const title = extractTag(block, "title");
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const url = linkMatch ? stripHtml(linkMatch[1]) : "";
    const description = extractTag(block, "description");
    const pubDate = extractTag(block, "pubDate") || new Date().toISOString();
    const mediaMatch = block.match(/(?:media:thumbnail|media:content)[^>]+url=["']([^"']+)["']/i);
    const imageUrl = mediaMatch?.[1] ?? null;

    if (!title || !url || !/^https?:\/\//.test(url)) continue;

    const parsedDate = Date.parse(pubDate);
    items.push({
      id: `${spec.source.toLowerCase().replace(/\s+/g, "-")}-${i}-${Buffer.from(url).toString("base64").slice(0, 10)}`,
      title,
      summary: description.slice(0, 260),
      url,
      source: spec.source,
      category: inferCategory(title, spec.category),
      publishedAt: Number.isNaN(parsedDate) ? new Date().toISOString() : new Date(parsedDate).toISOString(),
      imageUrl,
    });
  }
  return items;
}

export async function getGlobalNews(
  category?: string,
  query?: string
): Promise<ApiEnvelope<NewsItem[]>> {
  const cacheKey = "news:rss:all";
  let allEnvelope = getCached<ApiEnvelope<NewsItem[]>>(cacheKey);

  if (!allEnvelope) {
    const results = await Promise.allSettled(
      RSS_FEEDS.map(async (spec) => {
        const res = await fetchWithTimeout(spec.url, {}, 7500);
        if (!res.ok) throw new Error(`${spec.source} HTTP ${res.status}`);
        const xml = await res.text();
        return parseRssXml(xml, spec);
      })
    );

    const merged: NewsItem[] = [];
    const seenUrls = new Set<string>();
    const activeSources: string[] = [];

    results.forEach((r, idx) => {
      if (r.status === "fulfilled" && r.value.length > 0) {
        activeSources.push(RSS_FEEDS[idx].source);
        for (const item of r.value) {
          if (!seenUrls.has(item.url)) {
            seenUrls.add(item.url);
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
        source: activeSources.length > 0 ? activeSources.slice(0, 4).join(", ") : "Public RSS Feeds",
        fetchedAt: new Date().toISOString(),
        note:
          merged.length > 0
            ? `${merged.length} verified articles from ${activeSources.length} live feeds.`
            : "Live news feeds are currently unreachable. No articles fabricated.",
      },
    };
    if (merged.length > 0) {
      setCached(cacheKey, allEnvelope, 5 * 60 * 1000);
    }
  }

  let filtered = allEnvelope.data;
  if (category && category !== "All") {
    filtered = filtered.filter((n) => n.category.toLowerCase() === category.toLowerCase());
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
      coordinates: number[] | number[][];
      magnitudeValue?: number;
      magnitudeUnit?: string;
    }>;
  }>;
}

export async function getNaturalEvents(limit = 40): Promise<ApiEnvelope<NaturalEvent[]>> {
  const cacheKey = `eonet:${limit}`;
  const cached = getCached<ApiEnvelope<NaturalEvent[]>>(cacheKey);
  if (cached) return cached;

  try {
    const raw = await fetchJsonWithTimeout<EonetResponse>(
      `https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=${limit}`,
      {},
      9000
    );

    const events: NaturalEvent[] = [];
    for (const ev of raw.events ?? []) {
      const latest = ev.geometry?.[ev.geometry.length - 1];
      if (!latest) continue;
      let lng = 0;
      let lat = 0;
      if (latest.type === "Point" && Array.isArray(latest.coordinates)) {
        lng = Number(latest.coordinates[0]);
        lat = Number(latest.coordinates[1]);
      } else if (Array.isArray(latest.coordinates) && Array.isArray(latest.coordinates[0])) {
        const pt = latest.coordinates[0] as number[];
        lng = Number(pt[0]);
        lat = Number(pt[1]);
      } else {
        continue;
      }
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      events.push({
        id: ev.id,
        title: ev.title,
        category: ev.categories?.[0]?.title ?? "Natural Event",
        sourceUrl: ev.sources?.[0]?.url,
        date: latest.date,
        lat,
        lng,
        magnitudeValue: latest.magnitudeValue ?? null,
        magnitudeUnit: latest.magnitudeUnit ?? null,
        closed: Boolean(ev.closed),
      });
    }

    const envelope: ApiEnvelope<NaturalEvent[]> = {
      data: events,
      meta: {
        status: "LIVE",
        source: "NASA EONET v3",
        sourceUrl: "https://eonet.gsfc.nasa.gov",
        fetchedAt: new Date().toISOString(),
        note: `${events.length} active Earth natural events tracked.`,
      },
    };
    setCached(cacheKey, envelope, 10 * 60 * 1000);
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
