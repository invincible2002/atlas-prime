import { NextRequest, NextResponse } from "next/server";
import { getGdacsAlerts } from "@/lib/api/gdacs";
import { getCached, setCached } from "@/lib/api/http";
import { getGlobalNews, getNaturalEvents } from "@/lib/api/news";
import { getEarthquakes } from "@/lib/api/seismic";
import { getSpaceWeather } from "@/lib/api/space";
import { getGlobalHubWeather } from "@/lib/api/weather";
import type { AlertCounts, AlertsResponse, GlobalAlert, NewsItem } from "@/types";

const SEVERITY_RANK: Record<GlobalAlert["severity"], number> = {
  critical: 0,
  warning: 1,
  advisory: 2,
};

const REFRESH_INTERVAL_SEC = 20;
const PAGE_SIZE = 20;
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

// Exclude non-breaking formats (quizzes, opinion, podcasts, APOD) so news alerts stay high-signal
const NON_ALERT_TITLE_RE =
  /\b(quiz|podcast|opinion|editorial|review|crossword|explained|how to|top \d+|watch:|listen:|video:|apod:|in review)\b/i;

const CRITICAL_NEWS_RE =
  /\b(tsunami|earthquake|quake|eruption|volcan(?:o|ic)|missile|air ?strikes?|strike kills|explosions?|blasts?|evacuat(?:e|es|ed|ion)|state of emergency|cyber ?attack|cyclone|hurricane|typhoon|tornado|outbreak|pandemic|landslide|oil spill)\b/i;

const WARNING_NEWS_RE =
  /\b(wildfires?|floods?|flooding|severe storm|blizzard|heatwave|drought|blackout|outage|data breach|emergency|killed|deadly|dead|scores injured|injured|clash(?:es)?|warns? against|warning|alert|threat|attack|military action|plane crash|train crash|shipwreck|rescue)\b/i;

interface CachedAlertPool {
  allAlerts: GlobalAlert[];
  latestNews: NewsItem[];
  counts: AlertCounts;
  activeSources: string[];
  fetchedAt: string;
}

let lastAlertsForcedFetchMs = 0;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const forceFresh = searchParams.get("fresh") === "1";
  const rawPage = Number.parseInt(searchParams.get("page") ?? "0", 10);
  const requestedPage = Number.isFinite(rawPage) && rawPage >= 0 ? rawPage : 0;
  const sinceParam = searchParams.get("since");
  const sinceMs = sinceParam ? Date.parse(sinceParam) : NaN;
  const hasValidSince = Number.isFinite(sinceMs);

  const cacheKey = "alerts:pool:v3";
  const now = Date.now();
  const canForce = forceFresh && now - lastAlertsForcedFetchMs > 15_000;
  let pool = canForce ? null : getCached<CachedAlertPool>(cacheKey);

  if (!pool) {
    if (canForce) lastAlertsForcedFetchMs = now;

    const [quakesEnv, gdacsEnv, hubsEnv, spaceEnv, eventsEnv, newsEnv] = await Promise.all([
      getEarthquakes("4.5", "day", canForce),
      getGdacsAlerts(canForce),
      getGlobalHubWeather(),
      getSpaceWeather(),
      getNaturalEvents(12, canForce),
      getGlobalNews("All", "", canForce),
    ]);

    const alerts: GlobalAlert[] = [];

    // 1. USGS Seismic alerts (M4.5+ or tsunami-flagged, up to 12)
    const seismicAlerts = quakesEnv.data
      .filter((q) => q.tsunami || q.magnitude >= 4.5)
      .slice(0, 12);

    for (const q of seismicAlerts) {
      const severity: GlobalAlert["severity"] =
        q.tsunami || q.magnitude >= 5.5 ? "critical" : q.magnitude >= 5.0 ? "warning" : "advisory";
      alerts.push({
        id: `quake-${q.id}`,
        domain: "seismic",
        severity,
        title: q.place,
        detail: q.tsunami
          ? `Tsunami watch/alert flagged · Depth ${q.depthKm.toFixed(1)} km`
          : `Depth ${q.depthKm.toFixed(1)} km · USGS verified event`,
        metricLabel: `M ${q.magnitude.toFixed(1)}${q.tsunami ? " · TSUNAMI" : ""}`,
        href: "/news?tab=seismic",
        timestamp: q.time,
        source: "USGS Seismic",
      });
    }

    // 2. UN/EC GDACS Official Global Disaster Alerts (Red/Orange/Green across EQ, TC, FL, VO, WF, DR)
    alerts.push(...gdacsEnv.data);

    // 3. Open-Meteo Air Quality alerts across the 48 global reference cities (US AQI > 150)
    const aqHubs = hubsEnv.data
      .filter((h) => h.usAqi !== null && h.usAqi > 150)
      .sort((a, b) => (b.usAqi ?? 0) - (a.usAqi ?? 0))
      .slice(0, 8);

    for (const h of aqHubs) {
      const aqi = h.usAqi ?? 0;
      const severity: GlobalAlert["severity"] = aqi > 200 ? "critical" : "warning";
      alerts.push({
        id: `aq-${h.id}`,
        domain: "air-quality",
        severity,
        title: `${h.name}, ${h.country} — ${h.aqiCategory}`,
        detail:
          h.pm25 !== null
            ? `PM2.5 ${h.pm25.toFixed(1)} µg/m³ · Temp ${h.temperatureC.toFixed(1)}°C`
            : `Observed temperature ${h.temperatureC.toFixed(1)}°C · ${h.condition}`,
        metricLabel: `US AQI ${aqi}`,
        href: `/weather?lat=${h.lat}&lng=${h.lng}&name=${encodeURIComponent(h.name)}&country=${encodeURIComponent(h.country)}`,
        timestamp: hubsEnv.meta.fetchedAt,
        source: "Open-Meteo AQ",
      });
    }

    // 4. NOAA SWPC Space Weather alerts (Kp ≥ 4 or solar wind ≥ 600 km/s)
    const sw = spaceEnv.data;
    if (sw) {
      const kp = sw.estimatedKp ?? sw.kpIndex;
      if (kp !== null && kp >= 4) {
        alerts.push({
          id: `space-kp-${Math.round(kp * 10)}`,
          domain: "space",
          severity: kp >= 5 ? "critical" : "warning",
          title: `Geomagnetic Activity: ${sw.geomagneticLevel}`,
          detail: `${sw.auroraOutlook}${sw.solarWindKms !== null ? ` · Solar wind ${Math.round(sw.solarWindKms)} km/s` : ""}`,
          metricLabel: `Kp ${kp.toFixed(1)}`,
          href: "/satellites",
          timestamp: sw.updatedAt,
          source: "NOAA SWPC",
        });
      } else if (sw.solarWindKms !== null && sw.solarWindKms >= 600) {
        alerts.push({
          id: `space-wind-${Math.round(sw.solarWindKms)}`,
          domain: "space",
          severity: "advisory",
          title: "Elevated Solar Wind Stream",
          detail: `Current geomagnetic level: ${sw.geomagneticLevel} · ${sw.auroraOutlook}`,
          metricLabel: `${Math.round(sw.solarWindKms)} km/s`,
          href: "/satellites",
          timestamp: sw.updatedAt,
          source: "NOAA SWPC",
        });
      }
    }

    // 5. Open NASA EONET natural events (up to 10)
    for (const ev of eventsEnv.data.slice(0, 10)) {
      alerts.push({
        id: `event-${ev.id}`,
        domain: "event",
        severity: "advisory",
        title: ev.title,
        detail: `Active open event tracked at ${ev.lat.toFixed(2)}°, ${ev.lng.toFixed(2)}°`,
        metricLabel: ev.category,
        href: `/globe?lat=${ev.lat}&lng=${ev.lng}&name=${encodeURIComponent(ev.title)}`,
        timestamp: ev.date,
        source: "NASA EONET",
      });
    }

    // 6. Verified worldwide urgent/critical news alerts across 24 RSS feeds (≤ 24h old, primary-source HTTPS URLs)
    const twentyFourHoursAgoMs = now - 24 * 60 * 60 * 1000;
    const sixHoursAgoMs = now - 6 * 60 * 60 * 1000;

    const urgentNewsCandidates: GlobalAlert[] = [];
    for (const item of newsEnv.data) {
      const pubMs = Date.parse(item.publishedAt);
      if (Number.isNaN(pubMs) || pubMs < twentyFourHoursAgoMs || pubMs > now + 10 * 60 * 1000) continue;
      if (!item.url.startsWith("https://")) continue;
      if (NON_ALERT_TITLE_RE.test(item.title)) continue;

      const isCrit = CRITICAL_NEWS_RE.test(item.title);
      const isWarn = !isCrit && WARNING_NEWS_RE.test(item.title);
      if (!isCrit && !isWarn) continue;

      const isRecent6h = pubMs >= sixHoursAgoMs;
      const severity: GlobalAlert["severity"] = isCrit
        ? isRecent6h
          ? "critical"
          : "warning"
        : isRecent6h
          ? "warning"
          : "advisory";

      urgentNewsCandidates.push({
        id: `news-${item.id}`,
        domain: "news",
        severity,
        title: item.title,
        detail: item.summary || `Reported by ${item.source}. Click to verify primary source article.`,
        metricLabel: `${item.category}${item.region === "India" ? " · India" : " · World"}`,
        href: item.url,
        external: true,
        timestamp: item.publishedAt,
        source: item.source,
      });
    }

    urgentNewsCandidates.sort((a, b) => {
      const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (rankDiff !== 0) return rankDiff;
      return Date.parse(b.timestamp) - Date.parse(a.timestamp);
    });
    alerts.push(...urgentNewsCandidates.slice(0, 30));

    // Deduplicate identical titles across domains (e.g. syndicated alerts) & sort globally
    const seenIds = new Set<string>();
    const allAlerts: GlobalAlert[] = [];
    for (const a of alerts) {
      if (seenIds.has(a.id)) continue;
      seenIds.add(a.id);
      allAlerts.push(a);
    }

    allAlerts.sort((a, b) => {
      const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (rankDiff !== 0) return rankDiff;
      return Date.parse(b.timestamp) - Date.parse(a.timestamp);
    });

    const latestNews = newsEnv.data
      .filter((item) => {
        const pubMs = Date.parse(item.publishedAt);
        return !Number.isNaN(pubMs) && pubMs >= twentyFourHoursAgoMs && item.url.startsWith("https://");
      })
      .slice(0, 10);

    const counts: AlertCounts = { critical: 0, warning: 0, advisory: 0 };
    for (const a of allAlerts) {
      counts[a.severity] += 1;
    }

    const activeSources = [
      quakesEnv.meta.status === "LIVE" ? "USGS" : null,
      gdacsEnv.meta.status === "LIVE" ? "UN/EC GDACS" : null,
      hubsEnv.meta.status === "LIVE" || hubsEnv.meta.status === "HISTORICAL" ? "Open-Meteo" : null,
      spaceEnv.meta.status === "LIVE" ? "NOAA SWPC" : null,
      eventsEnv.meta.status === "LIVE" ? "NASA EONET" : null,
      newsEnv.meta.status === "LIVE" ? "24 Global RSS" : null,
    ].filter((s): s is string => s !== null);

    pool = {
      allAlerts,
      latestNews,
      counts,
      activeSources,
      fetchedAt: new Date().toISOString(),
    };

    if (activeSources.length > 0) {
      // 20s pool cache keeps auto-refresh responsive while upstream feeds protect rate limits
      setCached(cacheKey, pool, 20 * 1000);
    }
  }

  const totalAlerts = pool.allAlerts.length;
  const totalPages = Math.max(1, Math.ceil(totalAlerts / PAGE_SIZE));
  const safePage = requestedPage % totalPages;

  // Identify genuinely new alerts published since client's previous sync (pin them on top with isNew)
  const freshNewAlerts: GlobalAlert[] = [];
  const remainingPool: GlobalAlert[] = [];
  for (const a of pool.allAlerts) {
    const tMs = Date.parse(a.timestamp);
    if (hasValidSince && !Number.isNaN(tMs) && tMs > sinceMs) {
      freshNewAlerts.push({ ...a, isNew: true });
    } else {
      remainingPool.push(a);
    }
  }

  const pinnedNew = freshNewAlerts.slice(0, PAGE_SIZE);
  const remainingSlots = Math.max(0, PAGE_SIZE - pinnedNew.length);

  let batch: GlobalAlert[];
  if (remainingSlots === 0) {
    batch = pinnedNew;
  } else {
    const remPages = Math.max(1, Math.ceil(remainingPool.length / remainingSlots));
    const offset = (requestedPage % remPages) * remainingSlots;
    batch = [...pinnedNew, ...remainingPool.slice(offset, offset + remainingSlots)];
    if (batch.length < Math.min(PAGE_SIZE, totalAlerts)) {
      const seenBatch = new Set(batch.map((x) => x.id));
      for (const a of remainingPool) {
        if (batch.length >= PAGE_SIZE) break;
        if (!seenBatch.has(a.id)) {
          seenBatch.add(a.id);
          batch.push(a);
        }
      }
    }
  }

  const payload: AlertsResponse = {
    data: batch,
    latestNews: pool.latestNews,
    refreshIntervalSec: REFRESH_INTERVAL_SEC,
    totalAlerts,
    page: safePage,
    totalPages,
    pageSize: PAGE_SIZE,
    newCount: freshNewAlerts.length,
    counts: pool.counts,
    meta: {
      status: pool.activeSources.length > 0 ? "LIVE" : "UNAVAILABLE",
      source: pool.activeSources.length > 0 ? pool.activeSources.join(", ") : "Live Telemetry Feeds",
      fetchedAt: pool.fetchedAt,
      note:
        pool.activeSources.length > 0
          ? `Showing ${batch.length} of ${totalAlerts} verified alerts (Batch ${safePage + 1}/${totalPages}${
              freshNewAlerts.length > 0 ? ` · ${freshNewAlerts.length} NEW` : ""
            }) across ${pool.activeSources.length}/6 live feeds.`
          : "All upstream telemetry feeds are currently unreachable.",
    },
  };

  return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
}
