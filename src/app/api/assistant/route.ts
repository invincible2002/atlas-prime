import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAllCountries, getCountryIndicators } from "@/lib/api/countries";
import { getGlobalNews, getNaturalEvents } from "@/lib/api/news";
import { getIssTelemetry } from "@/lib/api/space";
import { getWeatherSnapshot } from "@/lib/api/weather";
import { formatCompactNumber, formatCurrencyCompact } from "@/lib/utilities/format";
import { checkRateLimit, rateLimitHeaders } from "@/lib/api/rateLimit";
import type { AssistantCitation, CountrySummary } from "@/types";

const requestSchema = z.object({
  message: z.string().min(2).max(1200),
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
          latestLife ? `Life Expectancy (${latestLife.year}): ${latestLife.value?.toFixed(1)} yrs` : "",
          latestNet ? `Internet Users (${latestNet.year}): ${latestNet.value?.toFixed(1)}%` : "",
          weather.data
            ? `Current weather near ${c.capital}: ${weather.data.current.temperatureC.toFixed(1)}°C, ${weather.data.current.condition}, humidity ${weather.data.current.humidityPct}%, wind ${weather.data.current.windSpeedKmh} km/h`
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
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Verified Context:\n${contextText || "No live context matched."}\n\nUser Question:\n${prompt}`,
                  },
                ],
              },
            ],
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
          : "Tip: Mention one or more country names (e.g., \"Compare India and Japan\"), \"latest news\", \"active natural events\", or \"ISS position\" to retrieve live telemetry.",
      ].join("\n")
    : "No matching live dataset was returned for that query. Try asking about a specific country (e.g. India, Brazil, Germany, Japan), comparing two countries, checking active natural events, latest news, or live ISS telemetry.";

  return NextResponse.json({
    reply: fallbackReply,
    mode: "DATA_MODE",
    citations,
    uncertainty:
      "Running in deterministic Grounded Data Mode (no server-side GEMINI_API_KEY or OPENAI_API_KEY configured). Only verified public API records are reported.",
  });
}
