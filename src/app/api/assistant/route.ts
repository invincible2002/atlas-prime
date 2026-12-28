import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAllCountries, getCountryIndicators } from "@/lib/api/countries";
import { getGlobalNews, getNaturalEvents } from "@/lib/api/news";
import { getEarthquakes } from "@/lib/api/seismic";
import { getIssTelemetry, getSpaceWeather } from "@/lib/api/space";
import { getGlobalHubWeather, getWeatherSnapshot } from "@/lib/api/weather";
import { formatCompactNumber, formatCurrencyCompact } from "@/lib/utilities/format";
import { checkRateLimit, rateLimitHeaders } from "@/lib/api/rateLimit";
import type { AssistantCitation, CountrySummary } from "@/types";

const historyItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(2000),
});

const requestSchema = z.object({
  message: z.string().min(2).max(1200),
  history: z.array(historyItemSchema).max(10).optional(),
});

function matchCountriesInPrompt(prompt: string, all: CountrySummary[]): CountrySummary[] {
  const lower = prompt.toLowerCase();
  const matches: CountrySummary[] = [];
  for (const c of all) {
    const nameLower = c.name.toLowerCase();
    if (nameLower.length >= 4 && new RegExp(`\\b${nameLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower)) {
      matches.push(c);
    } else if (c.name === "United States" && /\b(usa|u\.s\.|u\.s\.a\.|america)\b/.test(lower)) {
      matches.push(c);
    } else if (c.name === "United Kingdom" && /\b(uk|u\.k\.|britain)\b/.test(lower)) {
      matches.push(c);
    } else if (c.name === "United Arab Emirates" && /\buae\b/.test(lower)) {
      matches.push(c);
    }
    if (matches.length >= 3) break;
  }
  return matches;
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, "assistant", 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before submitting another analysis query." },
      { status: 429, headers: rateLimitHeaders(rl) }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a question between 2 and 1,200 characters." },
      { status: 400 }
    );
  }

  const prompt = parsed.data.message.trim();
  const history = parsed.data.history ?? [];
  const lower = prompt.toLowerCase();
  const citations: AssistantCitation[] = [];
  const contextBlocks: string[] = [];

  // Retrieve live grounded context from verified public APIs
  const countriesEnv = await getAllCountries();
  const matched = matchCountriesInPrompt(prompt, countriesEnv.data);

  if (matched.length > 0) {
    citations.push({
      label: "World Bank & Open Country Profiles",
      source: "https://data.worldbank.org",
      url: "https://data.worldbank.org",
      provenance: countriesEnv.meta.status,
    });

    for (const c of matched) {
      const [wb, weather] = await Promise.all([
        getCountryIndicators(c.cca3),
        getWeatherSnapshot(c.latlng[0], c.latlng[1], c.capital, c.name),
      ]);
      const latestGdp = wb.data.gdpUsd.at(-1);
      const latestGdpPc = wb.data.gdpPerCapita.at(-1);
      const latestLife = wb.data.lifeExpectancy.at(-1);
      const latestNet = wb.data.internetUsersPct.at(-1);
      const latestCo2 = wb.data.co2PerCapita.at(-1);

      if (wb.meta.status === "HISTORICAL") {
        citations.push({
          label: `World Bank (${c.cca3})`,
          source: "https://data.worldbank.org",
          url: `https://data.worldbank.org/country/${c.cca3}`,
          provenance: "HISTORICAL",
        });
      }
      if (weather.data) {
        citations.push({
          label: `Open-Meteo (${c.capital})`,
          source: "https://open-meteo.com",
          url: "https://open-meteo.com",
          provenance: "LIVE",
        });
      }

      contextBlocks.push(
        [
          `Country: ${c.name} (${c.cca3}) — Official: ${c.officialName}`,
          `Capital: ${c.capital} | Region: ${c.region}${c.subregion ? ` / ${c.subregion}` : ""}`,
          `Population: ${c.population.toLocaleString("en-US")} | Area: ${c.area.toLocaleString("en-US")} km²`,
          `Languages: ${c.languages.join(", ") || "N/A"} | Currencies: ${c.currencies.map((x) => `${x.code} (${x.name})`).join(", ") || "N/A"}`,
          latestGdp ? `Latest World Bank GDP (${latestGdp.year}): ${formatCurrencyCompact(latestGdp.value)}` : "GDP: Unavailable",
          latestGdpPc ? `GDP per Capita (${latestGdpPc.year}): ${formatCurrencyCompact(latestGdpPc.value)}` : "",
          latestCo2 ? `CO₂ per Capita (${latestCo2.year}): ${latestCo2.value?.toFixed(2)} tonnes` : "",
          latestLife ? `Life Expectancy (${latestLife.year}): ${latestLife.value?.toFixed(1)} yrs` : "",
          latestNet ? `Internet Users (${latestNet.year}): ${latestNet.value?.toFixed(1)}%` : "",
          weather.data
            ? `Current weather near ${c.capital}: ${weather.data.current.temperatureC.toFixed(1)}°C, ${weather.data.current.condition}, humidity ${weather.data.current.humidityPct}%, wind ${weather.data.current.windSpeedKmh} km/h${weather.data.airQuality?.usAqi !== null && weather.data.airQuality?.usAqi !== undefined ? `, US AQI ${weather.data.airQuality.usAqi} (${weather.data.airQuality.category})` : ""}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      );
    }
  }

  if (/(news|headline|event|disaster|wildfire|storm|earthquake|happening)/.test(lower)) {
    const [news, events] = await Promise.all([getGlobalNews("All", ""), getNaturalEvents(8)]);
    if (news.data.length > 0) {
      citations.push({
        label: "Public RSS News Feeds",
        source: news.meta.source,
        provenance: news.meta.status,
      });
      contextBlocks.push(
        "Latest Verified Headlines:\n" +
          news.data
            .slice(0, 6)
            .map((n) => `- [${n.category}] ${n.title} (${n.source})`)
            .join("\n")
      );
    }
    if (events.data.length > 0) {
      citations.push({
        label: "NASA EONET v3",
        source: "https://eonet.gsfc.nasa.gov",
        url: "https://eonet.gsfc.nasa.gov",
        provenance: events.meta.status,
      });
      contextBlocks.push(
        "Active Natural Events (NASA EONET):\n" +
          events.data
            .slice(0, 5)
            .map((e) => `- ${e.title} (${e.category}) at ${e.lat.toFixed(1)}°, ${e.lng.toFixed(1)}°`)
            .join("\n")
      );
    }
  }

  if (/(iss|space|satellite|orbit|launch)/.test(lower)) {
    const iss = await getIssTelemetry();
    if (iss.data) {
      citations.push({
        label: "WhereTheISS Telemetry",
        source: "https://wheretheiss.at",
        url: "https://wheretheiss.at",
        provenance: "LIVE",
      });
      contextBlocks.push(
        `Live ISS Position: lat ${iss.data.latitude.toFixed(2)}°, lng ${iss.data.longitude.toFixed(2)}°, altitude ${iss.data.altitudeKm.toFixed(1)} km, velocity ${Math.round(iss.data.velocityKmh).toLocaleString("en-US")} km/h, visibility: ${iss.data.visibility}.`
      );
    }
  }

  if (/(earthquake|seismic|quake|tremor|tsunami|richter)/.test(lower)) {
    const quakes = await getEarthquakes("2.5", "day");
    if (quakes.data.length > 0) {
      citations.push({
        label: "USGS Seismic Feed",
        source: "https://earthquake.usgs.gov",
        url: "https://earthquake.usgs.gov/earthquakes/map/",
        provenance: quakes.meta.status,
      });
      const tsunamiCount = quakes.data.filter((q) => q.tsunami).length;
      const top = [...quakes.data].sort((a, b) => b.magnitude - a.magnitude).slice(0, 5);
      contextBlocks.push(
        [
          `Live USGS Earthquakes (M2.5+ Past 24h): ${quakes.data.length} events recorded (${tsunamiCount} with tsunami flag).`,
          ...top.map(
            (q) =>
              `- M ${q.magnitude.toFixed(1)} — ${q.place} (depth ${q.depthKm} km, ${q.lat.toFixed(2)}°, ${q.lng.toFixed(2)}°)${q.tsunami ? " [TSUNAMI FLAG]" : ""}`
          ),
        ].join("\n")
      );
    }
  }

  if (/(solar|kp|aurora|geomagnetic|space weather|flare|sunspot)/.test(lower)) {
    const sw = await getSpaceWeather();
    if (sw.data) {
      citations.push({
        label: "NOAA SWPC Space Weather",
        source: "https://www.swpc.noaa.gov",
        url: "https://www.swpc.noaa.gov",
        provenance: sw.meta.status,
      });
      contextBlocks.push(
        [
          `Live NOAA SWPC Space Weather (${sw.data.updatedAt.slice(0, 16)} UTC):`,
          `- Planetary Kp Index: ${sw.data.estimatedKp?.toFixed(2) ?? sw.data.kpIndex ?? "N/A"} (${sw.data.geomagneticLevel})`,
          `- Solar Wind Speed: ${sw.data.solarWindKms !== null ? `${Math.round(sw.data.solarWindKms)} km/s` : "N/A"}`,
          `- F10.7cm Solar Flux: ${sw.data.solarFluxSfu !== null ? `${Math.round(sw.data.solarFluxSfu)} sfu` : "N/A"}`,
          `- Aurora Outlook: ${sw.data.auroraOutlook}`,
        ].join("\n")
      );
    }
  }

  if (/(weather|hottest|coldest|windiest|aqi|air quality|pollution|temperature|climate|hub)/.test(lower)) {
    const hubs = await getGlobalHubWeather();
    if (hubs.data.length > 0) {
      citations.push({
        label: "Open-Meteo 16-Hub Network",
        source: "https://open-meteo.com",
        url: "https://open-meteo.com",
        provenance: hubs.meta.status,
      });
      const warmest = [...hubs.data].sort((a, b) => b.temperatureC - a.temperatureC)[0];
      const coolest = [...hubs.data].sort((a, b) => a.temperatureC - b.temperatureC)[0];
      const windiest = [...hubs.data].sort((a, b) => b.windSpeedKmh - a.windSpeedKmh)[0];
      const worstAqi = hubs.data
        .filter((h) => h.usAqi !== null)
        .sort((a, b) => (b.usAqi ?? 0) - (a.usAqi ?? 0))[0];

      contextBlocks.push(
        [
          `Live Global Weather Hub Extremes (${hubs.data.length} monitoring hubs):`,
          `- Warmest: ${warmest.name} (${warmest.country}) — ${warmest.temperatureC.toFixed(1)}°C, ${warmest.condition}`,
          `- Coolest: ${coolest.name} (${coolest.country}) — ${coolest.temperatureC.toFixed(1)}°C, ${coolest.condition}`,
          `- Windiest: ${windiest.name} (${windiest.country}) — ${Math.round(windiest.windSpeedKmh)} km/h`,
          worstAqi
            ? `- Peak US AQI: ${worstAqi.name} (${worstAqi.country}) — AQI ${worstAqi.usAqi} (${worstAqi.aqiCategory})`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      );
    }
  }

  // If no specific domain matched, provide verified global summary snapshot
  if (contextBlocks.length === 0 && countriesEnv.data.length > 0) {
    const totalPop = countriesEnv.data.reduce((acc, c) => acc + c.population, 0);
    const topFive = countriesEnv.data.slice(0, 5);
    citations.push({
      label: "World Bank & Open Country Profiles",
      source: "https://data.worldbank.org",
      url: "https://data.worldbank.org",
      provenance: countriesEnv.meta.status,
    });
    contextBlocks.push(
      `Global Dataset Coverage: ${countriesEnv.data.length} countries/territories tracked, combined population ${formatCompactNumber(totalPop, 2)}.\nTop 5 by population: ${topFive.map((c) => `${c.name} (${formatCompactNumber(c.population)})`).join(", ")}.`
    );
  }

  const contextText = contextBlocks.join("\n\n");
  const systemPrompt = [
    "You are ATLAS PRIME AI Analyst — a scientific, concise, source-grounded global intelligence assistant.",
    "Only cite facts present in the verified context below or clearly state uncertainty when data is unavailable.",
    "Never fabricate live figures, classified intelligence, or unverified news.",
    "Format responses cleanly with concise headings/bullets.",
  ].join(" ");

  // Optional Server-side LLM Synthesis (Gemini or OpenAI)
  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;

  if (geminiKey) {
    try {
      const model = process.env.AI_MODEL || "gemini-2.5-flash";
      const geminiContents = [
        ...history.map((h) => ({
          role: h.role === "assistant" ? "model" : "user",
          parts: [{ text: h.content }],
        })),
        {
          role: "user",
          parts: [
            {
              text: `Verified Context:\n${contextText || "No live context matched."}\n\nUser Question:\n${prompt}`,
            },
          ],
        },
      ];
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: geminiContents,
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === "string" && text.trim()) {
          return NextResponse.json({
            reply: text.trim(),
            mode: "AI_SYNTHESIS",
            provider: "gemini",
            citations,
            uncertainty: "Verify critical decisions directly against cited primary sources.",
          });
        }
      }
    } catch {
      // Fall through to grounded DATA_MODE
    }
  }

  if (openAiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: process.env.AI_MODEL?.startsWith("gpt") ? process.env.AI_MODEL : "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            ...history.map((h) => ({ role: h.role, content: h.content })),
            {
              role: "user",
              content: `Verified Context:\n${contextText || "No live context matched."}\n\nUser Question:\n${prompt}`,
            },
          ],
          temperature: 0.25,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content;
        if (typeof text === "string" && text.trim()) {
          return NextResponse.json({
            reply: text.trim(),
            mode: "AI_SYNTHESIS",
            provider: "openai",
            citations,
            uncertainty: "Verify critical decisions directly against cited primary sources.",
          });
        }
      }
    } catch {
      // Fall through to grounded DATA_MODE
    }
  }

  // Deterministic grounded DATA_MODE (transparent, zero fabrication)
  const fallbackReply = contextText
    ? [
        "Here is the verified public data retrieved for your query:",
        "",
        contextText,
        "",
        matched.length >= 2
          ? `Comparison tip: Open the Analytics Center (/analytics) to chart historical World Bank indicators side-by-side for ${matched.map((m) => m.name).join(" vs ")}.`
          : "Tip: Ask about any country (e.g., \"Compare India and Japan\"), \"earthquakes today\", \"solar wind & aurora\", \"hottest hub & AQI\", \"latest news\", or \"ISS position\".",
      ].join("\n")
    : "No matching live dataset was returned for that query. Try asking about a country, earthquakes, solar weather & aurora, global weather hub extremes, active natural events, latest news, or live ISS telemetry.";

  return NextResponse.json({
    reply: fallbackReply,
    mode: "DATA_MODE",
    provider: "grounded",
    citations,
    uncertainty:
      "Running in deterministic Grounded Data Mode (no server-side GEMINI_API_KEY or OPENAI_API_KEY configured). Only verified public API records are reported.",
  });
}
