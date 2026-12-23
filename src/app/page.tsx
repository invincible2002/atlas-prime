import Link from "next/link";
import {
  Globe2,
  BarChart3,
  CloudSun,
  Newspaper,
  Orbit,
  Bot,
  Flag,
  ShieldCheck,
  ArrowUpRight,
} from "lucide-react";
import { HeroSection } from "@/components/home/HeroSection";
import { DATA_SOURCES } from "@/constants/globe";

const MODULES = [
  {
    href: "/globe",
    title: "3D Earth Explorer",
    desc: "Interactive WebGL planet with atmospheric scattering, clouds, city lights, animated global links, NASA EONET events, and live ISS tracking.",
    icon: Globe2,
    tag: "Three.js / R3F",
  },
  {
    href: "/dashboard",
    title: "Intelligence Center",
    desc: "Unified command view aggregating global demographics, live news, weather telemetry, active natural events, and system source status.",
    icon: BarChart3,
    tag: "Command View",
  },
  {
    href: "/countries",
    title: "Country Intelligence",
    desc: "Search and explore 250+ nations with MapLibre GeoJSON maps, dynamic country profiles, flags, and World Bank historical indicators.",
    icon: Flag,
    tag: "World Bank API",
  },
  {
    href: "/news",
    title: "Global News & Events",
    desc: "Real-time verified RSS feeds across World, Science, Tech, Space, Environment, Economy, Politics, and Security with source links.",
    icon: Newspaper,
    tag: "Live Syndication",
  },
  {
    href: "/weather",
    title: "Weather & Environment",
    desc: "Live temperature, humidity, pressure, wind, 7-day forecast charts, and US AQI / PM2.5 air quality powered by Open-Meteo.",
    icon: CloudSun,
    tag: "Open-Meteo",
  },
  {
    href: "/satellites",
    title: "Satellites & Space",
    desc: "Live ISS ground track, public CelesTrak orbital catalogs, and Launch Library 2 upcoming space missions with clear public-data labeling.",
    icon: Orbit,
    tag: "Civil Telemetry",
  },
  {
    href: "/analytics",
    title: "Analytics Center",
    desc: "Side-by-side multi-country World Bank comparisons, sortable global rankings, time-range filtering, and instant CSV/JSON export.",
    icon: BarChart3,
    tag: "Recharts",
  },
  {
    href: "/assistant",
    title: "AI Intelligence Assistant",
    desc: "Ask questions about nations, live weather, news, or orbital telemetry with server-side grounding, explicit uncertainty, and citations.",
    icon: Bot,
    tag: "Source-Grounded",
  },
];

export default function HomePage() {
  return (
    <>
      <HeroSection />

      {/* Platform Architecture Showcase */}
      <section className="mx-auto max-w-[1440px] px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.26em] text-cyan-400">
              Platform Modules
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Verified Planetary Intelligence
            </h2>
          </div>
          <p className="max-w-md text-sm text-slate-400 leading-relaxed">
            Every visualization distinguishes live API feeds, historical World Bank series, reference markers, and unavailable sources — zero fabricated telemetry.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.href}
                href={m.href}
                className="glass-panel glass-panel-hover group rounded-2xl p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-400/10 text-cyan-300">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                      {m.tag}
                    </span>
                  </div>
                  <h3 className="mt-5 text-lg font-semibold text-white group-hover:text-cyan-300 transition-colors">
                    {m.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{m.desc}</p>
                </div>
                <div className="mt-5 flex items-center gap-1 text-xs font-medium text-cyan-300/90">
                  <span>Open module</span>
                  <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Transparency & Data Sources */}
      <section className="border-t border-white/[0.06] bg-[#040914]/65">
        <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-4 space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Data Integrity Standard</span>
              </div>
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Open, Verifiable Public Sources
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                ATLAS PRIME proxies public scientific APIs through validated Next.js route handlers with explicit freshness badges, timeouts, and honest failure states.
              </p>
              <Link
                href="/about"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-300 hover:text-cyan-200"
              >
                Inspect methodology <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="lg:col-span-8 grid gap-3 sm:grid-cols-2">
              {DATA_SOURCES.map((src) => (
                <div
                  key={src.name}
                  className="glass-panel rounded-xl px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{src.name}</p>
                    <p className="text-xs text-slate-400">{src.domain}</p>
                  </div>
                  <span className="shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[10px] text-cyan-300">
                    {src.freshness}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
