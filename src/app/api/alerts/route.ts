import { NextRequest, NextResponse } from "next/server";
import { getCached, setCached } from "@/lib/api/http";
import { getGlobalNews, getNaturalEvents } from "@/lib/api/news";
import { getEarthquakes } from "@/lib/api/seismic";
import { getSpaceWeather } from "@/lib/api/space";
import { getGlobalHubWeather } from "@/lib/api/weather";
import type { AlertsResponse, GlobalAlert } from "@/types";

const SEVERITY_RANK: Record<GlobalAlert["severity"], number> = {
  critical: 0,
  warning: 1,
  advisory: 2,
};

const REFRESH_INTERVAL_SEC = 120;
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

// Exclude non-breaking formats (quizzes, opinion, podcasts, APOD) so news alerts stay high-signal
const NON_ALERT_TITLE_RE =
  /\b(quiz|podcast|opinion|editorial|review|crossword|explained|how to|top \d+|watch:|listen:|video:|apod:)\b/i;

const CRITICAL_NEWS_RE =
  /\b(tsunami|earthquake|quake|eruption|volcan(?:o|ic)|missile|air ?strikes?|explosions?|blasts?|evacuat(?:e|es|ed|ion)|state of emergency|cyber ?attack|cyclone|hurricane|typhoon|tornado|outbreak|pandemic|landslide)\b/i;

const WARNING_NEWS_RE =
  /\b(wildfires?|floods?|flooding|severe storm|blizzard|heatwave|blackout|outage|data breach|emergency|killed|deadly|scores injured|clash(?:es)?|warning|alert|threat)\b/i;

let lastAlertsForcedFetchMs = 0;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const forceFresh = searchParams.get("fresh") === "1";
  const cacheKey = "alerts:global-v2";
  const now = Date.now();
  const canForce = forceFresh && now - lastAlertsForcedFetchMs > 15_000;
  const cached = canForce ? null : getCached<AlertsResponse>(cacheKey);
  if (cached) {
    return NextResponse.json(cached, { headers: NO_STORE_HEADERS });
  }

  if (canForce) lastAlertsForcedFetchMs = now;

  const [quakesEnv, hubsEnv, spaceEnv, eventsEnv, newsEnv] = await Promise.all([
    getEarthquakes("4.5", "day", canForce),
    getGlobalHubWeather(),
    getSpaceWeather(),
    getNaturalEvents(6, canForce),
    getGlobalNews("All", "", canForce),
  ]);

  const alerts: GlobalAlert[] = [];

  // 1. Seismic alerts (USGS M5.0+ or tsunami-flagged M4.5+)
  const seismicAlerts = quakesEnv.data
    .filter((q) => q.tsunami || q.magnitude >= 5.0)
    .slice(0, 6);

  for (const q of seismicAlerts) {
    const severity: GlobalAlert["severity"] =
      q.tsunami || q.magnitude >= 5.5 ? "critical" : "warning";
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

  // 2. Air Quality alerts across the 16 global reference hubs (US AQI > 150)
  const aqHubs = hubsEnv.data
    .filter((h) => h.usAqi !== null && h.usAqi > 150)
    .sort((a, b) => (b.usAqi ?? 0) - (a.usAqi ?? 0))
    .slice(0, 6);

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

  // 3. Space weather alerts (NOAA SWPC Kp ≥ 4 or solar wind ≥ 600 km/s)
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

  // 4. Open NASA EONET natural events (top 4)
  for (const ev of eventsEnv.data.slice(0, 4)) {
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

  // 5. Verified urgent breaking news alerts strictly from live RSS (<= 12h old, headline-matched)
  const twelveHoursAgoMs = now - 12 * 60 * 60 * 1000;
  const sixHoursAgoMs = now - 6 * 60 * 60 * 1000;
  const twentyFourHoursAgoMs = now - 24 * 60 * 60 * 1000;

  const urgentNewsCandidates: GlobalAlert[] = [];
  for (const item of newsEnv.data) {
    const pubMs = Date.parse(item.publishedAt);
    if (Number.isNaN(pubMs) || pubMs < twelveHoursAgoMs || pubMs > now + 10 * 60 * 1000) continue;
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
      metricLabel: `${item.category} · News`,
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
  alerts.push(...urgentNewsCandidates.slice(0, 5));

  // Separate curated list of latest verified RSS headlines (last 24h, exact source links)
  const latestNews = newsEnv.data
    .filter((item) => {
      const pubMs = Date.parse(item.publishedAt);
      return !Number.isNaN(pubMs) && pubMs >= twentyFourHoursAgoMs && item.url.startsWith("https://");
    })
    .slice(0, 8);

  alerts.sort((a, b) => {
    const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return Date.parse(b.timestamp) - Date.parse(a.timestamp);
  });

  const activeSources = [
    quakesEnv.meta.status === "LIVE" ? "USGS" : null,
    hubsEnv.meta.status === "LIVE" ? "Open-Meteo" : null,
    spaceEnv.meta.status === "LIVE" ? "NOAA SWPC" : null,
    eventsEnv.meta.status === "LIVE" ? "NASA EONET" : null,
    newsEnv.meta.status === "LIVE" ? "Verified RSS" : null,
  ].filter((s): s is string => s !== null);

  const payload: AlertsResponse = {
    data: alerts,
    latestNews,
    refreshIntervalSec: REFRESH_INTERVAL_SEC,
    meta: {
      status: activeSources.length > 0 ? "LIVE" : "UNAVAILABLE",
      source: activeSources.length > 0 ? activeSources.join(", ") : "Live Telemetry Feeds",
      fetchedAt: new Date().toISOString(),
      note:
        activeSources.length > 0
          ? `${alerts.length} active alert${alerts.length === 1 ? "" : "s"} & ${latestNews.length} verified headlines across ${activeSources.length}/5 live feeds.`
          : "All upstream telemetry feeds are currently unreachable.",
    },
  };

  if (activeSources.length > 0) {
    // 90s server cache guarantees every 2-minute client auto-refresh pulls fresh upstream data
    setCached(cacheKey, payload, 90 * 1000);
  }
  return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
}
