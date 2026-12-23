# ATLAS PRIME

**Global Intelligence & Analytics Network**  
*Discover. Analyze. Understand.*

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Finvincible2002%2Fatlas-prime)

ATLAS PRIME is a Next.js App Router global intelligence platform featuring an interactive 3D WebGL Earth, MapLibre GL JS world maps, Recharts analytics, verified live public datasets, optional Supabase authentication, and a source-grounded AI intelligence assistant.

## Core Modules

- **`/`** — Cinematic 3D Earth hero, live ISS & NASA EONET telemetry strip, and platform overview
- **`/globe`** — Full-screen interactive 3D Earth Explorer with layer toggles (clouds, link arcs, night city lights, live natural events, auto-rotate), reference hub fly-to list, and node/event inspector
- **`/dashboard`** — Global Intelligence Command Center aggregating live KPIs, NASA EONET map, regional population chart, global hub weather, and latest verified RSS news
- **`/countries` & `/countries/[code]`** — Searchable directory of 250 countries/territories with MapLibre world map, flags, dynamic profiles, live capital weather/AQI, and World Bank historical charts
- **`/news`** — Verified public RSS news feeds (World, Technology, Science, Space, Environment, Economy, Politics, Security) and NASA EONET natural events with bookmarking
- **`/weather`** — Real-time weather, hourly temperature/wind chart, 7-day forecast, and air quality (US AQI, PM2.5, PM10, O₃, NO₂) powered by Open-Meteo
- **`/satellites`** — Live ISS orbital telemetry & ground track, CelesTrak civil GP satellite catalog, and Launch Library 2 upcoming space missions
- **`/analytics`** — Multi-country World Bank historical comparison builder, rankings table, and CSV/JSON export
- **`/assistant`** — Source-grounded AI Intelligence Assistant with server-side API abstraction, citations, and transparent uncertainty notices
- **`/auth`** — Supabase authentication (login, signup, password recovery) plus local saved countries and bookmarked articles

## Data Integrity

Every visualization displays explicit provenance badges: **Live**, **Historical**, **Reference**, or **Unavailable**. No live data, news, or classified satellite intelligence is fabricated.

Public sources used (no API keys required):
- **World Bank API v2** & **Open Country Profiles (`mledoze/countries`)**
- **Open-Meteo Forecast, Air Quality & Geocoding APIs**
- **NASA EONET v3**
- **Public RSS News Feeds** (BBC, NASA, NPR, Ars Technica)
- **WhereTheISS**, **CelesTrak GP Catalog**, **Launch Library 2**

## Local Development

```bash
npm install
npm run dev
```

Build and run in production mode:

```bash
npm run build
npm start
```

## Optional Environment Variables

Copy `.env.example` to `.env.local` to enable cloud auth or LLM synthesis:

- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Enable Supabase Auth & cross-device sync (apply `supabase/migrations/001_atlas_prime.sql`)
- `GEMINI_API_KEY` or `OPENAI_API_KEY` (server-side only) — Upgrade `/api/assistant` from deterministic **Grounded Data Mode** to **AI Synthesis**
- `AI_MODEL` — Optional model override (defaults to `gemini-2.5-flash`)
