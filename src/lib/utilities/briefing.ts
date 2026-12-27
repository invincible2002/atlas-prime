import { formatCompactNumber } from "@/lib/utilities/format";
import type {
  EarthquakeEvent,
  GlobalAlert,
  GlobalHubWeather,
  IssTelemetry,
  NewsItem,
  SpaceWeatherSummary,
} from "@/types";

export interface BriefingInput {
  scopeTitle: string;
  generatedAt?: string;
  alerts: GlobalAlert[];
  alertsNote?: string;
  latestNews: NewsItem[];
  quakes?: EarthquakeEvent[];
  spaceWeather?: SpaceWeatherSummary | null;
  hubs?: GlobalHubWeather[];
  naturalEventsCount?: number;
  countriesCount?: number;
  worldPopulation?: number;
  iss?: IssTelemetry | null;
}

export function buildBriefingMarkdown(input: BriefingInput): string {
  const ts = input.generatedAt ?? new Date().toISOString();
  const lines: string[] = [
    `# ATLAS PRIME — ${input.scopeTitle}`,
    "",
    `- **Generated (UTC)**: ${ts}`,
    `- **Source Policy**: Public verified open-source telemetry only; no classified data or fabricated items.`,
    input.alertsNote ? `- **Feed Status**: ${input.alertsNote}` : null,
    "",
  ].filter((l): l is string => l !== null);

  if (
    input.worldPopulation !== undefined ||
    input.countriesCount !== undefined ||
    input.naturalEventsCount !== undefined ||
    input.spaceWeather !== undefined ||
    input.iss !== undefined
  ) {
    lines.push("## Global Telemetry Snapshot", "");
    if (input.worldPopulation && input.countriesCount) {
      lines.push(
        `- **Tracked Nations / Population**: ${input.countriesCount} entries · ${formatCompactNumber(input.worldPopulation, 2)} (World Bank)`
      );
    }
    if (input.naturalEventsCount !== undefined) {
      lines.push(`- **Open Natural Events (NASA EONET v3)**: ${input.naturalEventsCount}`);
    }
    if (input.quakes) {
      const top = input.quakes[0];
      lines.push(
        `- **Earthquakes (USGS M2.5+ past 24h)**: ${input.quakes.length}${
          top ? ` · Largest: M ${top.magnitude.toFixed(1)} — ${top.place}` : ""
        }`
      );
    }
    if (input.spaceWeather) {
      const kp = input.spaceWeather.estimatedKp ?? input.spaceWeather.kpIndex;
      lines.push(
        `- **Space Weather (NOAA SWPC)**: Kp ${kp !== null ? kp.toFixed(2) : "N/A"} (${input.spaceWeather.geomagneticLevel})${
          input.spaceWeather.solarWindKms !== null
            ? ` · Solar Wind ${Math.round(input.spaceWeather.solarWindKms)} km/s`
            : ""
        }`
      );
    } else if (input.spaceWeather === null) {
      lines.push("- **Space Weather (NOAA SWPC)**: Unavailable");
    }
    if (input.iss) {
      lines.push(
        `- **ISS Live Position (WhereTheISS)**: ${input.iss.latitude.toFixed(2)}°, ${input.iss.longitude.toFixed(2)}° · Altitude ${input.iss.altitudeKm.toFixed(1)} km`
      );
    }
    lines.push("");
  }

  lines.push(`## Active Alerts (${input.alerts.length})`, "");
  if (input.alerts.length === 0) {
    lines.push("_All monitored alert feeds are currently quiet._", "");
  } else {
    for (const a of input.alerts) {
      lines.push(
        `- **[${a.severity.toUpperCase()} · ${a.domain}] ${a.title}** (${a.metricLabel})`,
        `  - ${a.detail}`,
        `  - Source: ${a.source} · Timestamp: ${a.timestamp}${a.external ? ` · Link: ${a.href}` : ""}`
      );
    }
    lines.push("");
  }

  if (input.hubs && input.hubs.length > 0) {
    const warmest = [...input.hubs].sort((a, b) => b.temperatureC - a.temperatureC)[0];
    const coolest = [...input.hubs].sort((a, b) => a.temperatureC - b.temperatureC)[0];
    const unhealthy = input.hubs
      .filter((h) => h.usAqi !== null && h.usAqi > 150)
      .sort((a, b) => (b.usAqi ?? 0) - (a.usAqi ?? 0));

    lines.push(`## Global Weather Hubs (${input.hubs.length} Open-Meteo stations)`, "");
    lines.push(`- **Warmest Hub**: ${warmest.name}, ${warmest.country} (${warmest.temperatureC.toFixed(1)}°C)`);
    lines.push(`- **Coolest Hub**: ${coolest.name}, ${coolest.country} (${coolest.temperatureC.toFixed(1)}°C)`);
    if (unhealthy.length > 0) {
      lines.push(
        `- **Air Quality Alerts (US AQI > 150)**: ${unhealthy
          .map((h) => `${h.name} (AQI ${h.usAqi} · ${h.aqiCategory})`)
          .join(", ")}`
      );
    } else {
      lines.push("- **Air Quality Alerts (US AQI > 150)**: None across monitored hubs");
    }
    lines.push("");
  }

  lines.push(`## Verified Latest Headlines (${input.latestNews.length})`, "");
  if (input.latestNews.length === 0) {
    lines.push("_No recent verified headlines available._", "");
  } else {
    for (const item of input.latestNews) {
      lines.push(
        `- **[${item.source}${item.region ? ` · ${item.region}` : ""}]** [${item.title}](${item.url})`,
        `  - Category: ${item.category} · Published (UTC): ${item.publishedAt}`
      );
    }
    lines.push("");
  }

  lines.push("---", "_Exported from ATLAS PRIME — Discover. Analyze. Understand._");
  return lines.join("\n");
}

export function buildBriefingJson(input: BriefingInput): string {
  const payload = {
    brand: "ATLAS PRIME",
    title: input.scopeTitle,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    provenanceNotice:
      "All telemetry, alerts, and headlines come from verified open public sources. No classified data or fabricated entries.",
    alertsNote: input.alertsNote ?? null,
    summary: {
      worldPopulation: input.worldPopulation ?? null,
      countriesCount: input.countriesCount ?? null,
      naturalEventsCount: input.naturalEventsCount ?? null,
      earthquakes24hCount: input.quakes?.length ?? null,
      largestEarthquake: input.quakes?.[0] ?? null,
      spaceWeather: input.spaceWeather ?? null,
      iss: input.iss ?? null,
      weatherHubsCount: input.hubs?.length ?? null,
    },
    activeAlerts: input.alerts,
    latestVerifiedNews: input.latestNews,
    unhealthyAqiHubs: (input.hubs ?? []).filter((h) => h.usAqi !== null && h.usAqi > 150),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
