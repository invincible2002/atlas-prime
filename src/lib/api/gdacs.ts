import { fetchWithTimeout, getCached, setCached, stripHtml } from "@/lib/api/http";
import type { ApiEnvelope, GlobalAlert } from "@/types";

const GDACS_RSS_URL = "https://www.gdacs.org/xml/rss.xml";

const EVENT_TYPE_LABELS: Record<string, string> = {
  EQ: "Earthquake",
  TC: "Cyclone",
  FL: "Flood",
  VO: "Volcano",
  WF: "Wildfire",
  DR: "Drought",
};

const SEVERITY_RANK: Record<GlobalAlert["severity"], number> = {
  critical: 0,
  warning: 1,
  advisory: 2,
};

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  return m ? stripHtml(m[1]) : "";
}

function normalizeGdacsLink(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("http://www.gdacs.org/")) {
    return trimmed.replace("http://", "https://");
  }
  return trimmed;
}

let lastGdacsForcedFetchMs = 0;

export async function getGdacsAlerts(forceFresh = false): Promise<ApiEnvelope<GlobalAlert[]>> {
  const cacheKey = "gdacs:rss:v1";
  const now = Date.now();
  const canForce = forceFresh && now - lastGdacsForcedFetchMs > 15_000;
  const cached = canForce ? null : getCached<ApiEnvelope<GlobalAlert[]>>(cacheKey);
  if (cached) return cached;

  try {
    if (canForce) lastGdacsForcedFetchMs = now;
    const res = await fetchWithTimeout(GDACS_RSS_URL, { cache: "no-store" }, 8500);
    if (!res.ok) throw new Error(`GDACS HTTP ${res.status}`);
    const xml = await res.text();
    const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
    const maxFutureMs = now + 10 * 60 * 1000;

    const allParsed: Array<GlobalAlert & { eventType: string }> = [];
    const seenIds = new Set<string>();

    for (const block of blocks) {
      const isCurrent = extractTag(block, "gdacs:iscurrent").toLowerCase();
      if (isCurrent && isCurrent !== "true") continue;

      const guid = extractTag(block, "guid");
      const title = extractTag(block, "title");
      const description = extractTag(block, "description");
      const rawLink = extractTag(block, "link");
      const url = normalizeGdacsLink(rawLink);
      const rawDate = extractTag(block, "pubDate") || extractTag(block, "gdacs:datemodified");
      const eventType = (extractTag(block, "gdacs:eventtype") || "DR").toUpperCase();
      const alertLevel = extractTag(block, "gdacs:alertlevel") || "Green";
      const country = extractTag(block, "gdacs:country");

      if (!title || !guid || !url.startsWith("https://") || !rawDate) continue;
      if (seenIds.has(guid)) continue;

      const parsedDate = Date.parse(rawDate);
      if (Number.isNaN(parsedDate) || parsedDate > maxFutureMs) continue;

      seenIds.add(guid);

      const levelLower = alertLevel.toLowerCase();
      const severity: GlobalAlert["severity"] =
        levelLower === "red" ? "critical" : levelLower === "orange" ? "warning" : "advisory";
      const typeLabel = EVENT_TYPE_LABELS[eventType] ?? "Disaster";

      allParsed.push({
        id: `gdacs-${guid}`,
        domain: "disaster",
        severity,
        title,
        detail: description || `${typeLabel} alert${country ? ` in ${country}` : ""} verified by UN/EC GDACS.`,
        metricLabel: `GDACS ${alertLevel} · ${typeLabel}`,
        href: url,
        external: true,
        timestamp: new Date(parsedDate).toISOString(),
        source: "UN/EC GDACS",
        eventType,
      });
    }

    // Prioritize all Red/Orange alerts first, then balance disaster types so wildfires do not crowd out cyclones/floods/quakes
    allParsed.sort((a, b) => {
      const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (rankDiff !== 0) return rankDiff;
      return Date.parse(b.timestamp) - Date.parse(a.timestamp);
    });

    const selected: GlobalAlert[] = [];
    const typeCounts: Record<string, number> = {};

    for (const item of allParsed) {
      const isUrgent = item.severity === "critical" || item.severity === "warning";
      const maxForType = isUrgent ? 15 : item.eventType === "WF" || item.eventType === "DR" ? 6 : 8;
      const count = typeCounts[item.eventType] ?? 0;
      if (!isUrgent && count >= maxForType) continue;
      typeCounts[item.eventType] = count + 1;
      selected.push({
        id: item.id,
        domain: item.domain,
        severity: item.severity,
        title: item.title,
        detail: item.detail,
        metricLabel: item.metricLabel,
        href: item.href,
        external: item.external,
        timestamp: item.timestamp,
        source: item.source,
      });
      if (selected.length >= 28) break;
    }

    const envelope: ApiEnvelope<GlobalAlert[]> = {
      data: selected,
      meta: {
        status: selected.length > 0 ? "LIVE" : "UNAVAILABLE",
        source: "UN/EC GDACS Global Disaster Alerts",
        sourceUrl: "https://www.gdacs.org",
        fetchedAt: new Date().toISOString(),
        note: `${selected.length} active UN/EC GDACS disaster alerts (selected from ${allParsed.length} current events).`,
      },
    };
    if (selected.length > 0) {
      setCached(cacheKey, envelope, 90 * 1000);
    }
    return envelope;
  } catch (err) {
    return {
      data: [],
      meta: {
        status: "UNAVAILABLE",
        source: "UN/EC GDACS Global Disaster Alerts",
        sourceUrl: "https://www.gdacs.org",
        fetchedAt: new Date().toISOString(),
        note: err instanceof Error ? err.message : "GDACS disaster alert feed unreachable.",
      },
    };
  }
}
