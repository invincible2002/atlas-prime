"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Globe2, Radar, MapPin, X, Activity } from "lucide-react";
import { GlobeViewport } from "@/components/globe/GlobeViewport";
import { LocationSearchBox } from "@/components/search/LocationSearchBox";
import { GLOBE_ARCS, GLOBE_HUBS } from "@/constants/globe";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatCoords } from "@/lib/utilities/format";
import type {
  ApiEnvelope,
  EarthquakeEvent,
  GlobeHub,
  IssTelemetry,
  NaturalEvent,
  SpaceWeatherSummary,
} from "@/types";

export function HeroSection() {
  const router = useRouter();
  const [selectedHub, setSelectedHub] = useState<GlobeHub | null>(null);

  const { data: issEnvelope } = useQuery<ApiEnvelope<IssTelemetry | null>>({
    queryKey: ["iss-live"],
    queryFn: async () => {
      const r = await fetch("/api/space?only=iss");
      if (!r.ok) throw new Error("ISS fetch failed");
      return r.json();
    },
    refetchInterval: 20_000,
  });

  const { data: eventsEnvelope } = useQuery<ApiEnvelope<NaturalEvent[]>>({
    queryKey: ["eonet-hero"],
    queryFn: async () => {
      const r = await fetch("/api/news?type=events");
      if (!r.ok) throw new Error("Events fetch failed");
      return r.json();
    },
    staleTime: 5 * 60_000,
  });

  const { data: quakesEnvelope } = useQuery<ApiEnvelope<EarthquakeEvent[]>>({
    queryKey: ["dashboard-seismic"],
    queryFn: async () => {
      const r = await fetch("/api/seismic?mag=2.5&period=day");
      if (!r.ok) throw new Error("Seismic fetch failed");
      return r.json();
    },
    staleTime: 2 * 60_000,
  });

  const { data: swEnvelope } = useQuery<ApiEnvelope<SpaceWeatherSummary | null>>({
    queryKey: ["dashboard-space-weather"],
    queryFn: async () => {
      const r = await fetch("/api/space?only=weather");
      if (!r.ok) throw new Error("Space weather fetch failed");
      return r.json();
    },
    staleTime: 2 * 60_000,
  });

  const iss = issEnvelope?.data ?? null;
  const events = eventsEnvelope?.data ?? [];
  const quakes = quakesEnvelope?.data ?? [];
  const sw = swEnvelope?.data ?? null;

  return (
    <section className="relative min-h-[calc(100vh-4rem)] w-full overflow-hidden bg-[#03060d]">
      {/* Full-bleed interactive 3D Earth canvas */}
      <div className="absolute inset-0 z-0">
        <GlobeViewport
          hubs={GLOBE_HUBS}
          arcs={GLOBE_ARCS}
          events={events}
          iss={iss}
          selectedHub={selectedHub}
          onSelectHub={(hub) => setSelectedHub(hub)}
          showClouds
          showArcs
          showNightLights
          showEvents
          autoRotate
          className="h-full w-full"
        />
      </div>

      {/* Subtle directional vignette so hero typography stays razor-sharp on all devices */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-r from-[#03060d]/92 via-[#03060d]/55 to-[#03060d]/25 lg:via-[#03060d]/42 lg:to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-32 bg-gradient-to-t from-[#03060d] to-transparent"
      />

      {/* Foreground Hero Content */}
      <div className="relative z-20 mx-auto flex min-h-[calc(100vh-4rem)] max-w-[1440px] flex-col justify-between px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16 pointer-events-none">
        <div className="max-w-2xl pt-2 lg:pt-12 pointer-events-auto">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="mb-5 flex flex-wrap items-center gap-2.5"
          >
            <ProvenanceBadge
              status={iss ? "LIVE" : events.length > 0 ? "LIVE" : "SAMPLE"}
              source={iss ? "Orbital Telemetry Online" : "Open Data Network"}
            />
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-slate-400">
              {GLOBE_HUBS.length} Active Reference Nodes
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="text-4xl font-bold tracking-[0.06em] text-white sm:text-6xl lg:text-7xl leading-[0.98]"
          >
            ATLAS<span className="text-cyan-400"> PRIME</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16 }}
            className="mt-4 font-mono text-xs uppercase tracking-[0.32em] text-sky-300/90 sm:text-sm"
          >
            Global Intelligence Network
          </motion.p>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.22 }}
            className="mt-5 text-xl font-medium text-slate-100 sm:text-2xl tracking-[0.02em]"
          >
            Discover. Analyze. Understand.
          </motion.p>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.28 }}
            className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base"
          >
            An interactive 3D planetary command interface unifying verified country profiles, World Bank indicators, live meteorology, NASA natural events, public orbital telemetry, global news, and grounded AI analysis.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.31 }}
            className="relative z-30 mt-6 max-w-xl"
          >
            <LocationSearchBox
              compact
              showExamples={false}
              placeholder="Search any country, village, mandal, street, or PIN code…"
              onSelect={(loc) => {
                router.push(
                  `/globe?lat=${loc.lat}&lng=${loc.lng}&name=${encodeURIComponent(loc.name)}`
                );
              }}
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.36 }}
            className="mt-6 flex flex-wrap gap-3.5"
          >
            <Link
              href="/globe"
              className="glow-cyan inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-3 text-xs font-bold uppercase tracking-[0.16em] text-[#020814] transition hover:bg-cyan-300"
            >
              <Globe2 className="h-4 w-4" aria-hidden="true" />
              <span>Explore the World</span>
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-[#081226]/75 px-5 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-white backdrop-blur-md transition hover:border-cyan-400/50 hover:bg-[#0d1c3a]/90"
            >
              <Radar className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>Enter Intelligence Center</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </motion.div>
        </div>

        {/* Bottom live telemetry bar */}
        <div className="mt-10 flex flex-wrap items-end justify-between gap-4 pointer-events-auto">
          <div className="glass-panel rounded-xl px-4 py-3 flex flex-wrap items-center gap-5 text-xs">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <span className="font-mono uppercase tracking-wider text-slate-400">ISS:</span>
              <span className="font-mono text-white">
                {iss ? formatCoords(iss.latitude, iss.longitude) : "Loading…"}
              </span>
            </div>
            <div className="h-4 w-px bg-white/10 hidden sm:block" aria-hidden="true" />
            <div>
              <span className="font-mono uppercase tracking-wider text-slate-400">Altitude: </span>
              <span className="font-mono text-cyan-300">
                {iss ? `${iss.altitudeKm.toFixed(0)} km` : "—"}
              </span>
            </div>
            <div className="h-4 w-px bg-white/10 hidden sm:block" aria-hidden="true" />
            <div>
              <span className="font-mono uppercase tracking-wider text-slate-400">EONET Events: </span>
              <span className="font-mono text-amber-300">{events.length > 0 ? events.length : "—"}</span>
            </div>
            <div className="h-4 w-px bg-white/10 hidden sm:block" aria-hidden="true" />
            <Link href="/news?tab=seismic" className="hover:opacity-85 transition">
              <span className="font-mono uppercase tracking-wider text-slate-400">Quakes: </span>
              <span className="font-mono text-orange-300">
                {quakes.length > 0 ? `${quakes.length} M2.5+` : "—"}
              </span>
            </Link>
            <div className="h-4 w-px bg-white/10 hidden sm:block" aria-hidden="true" />
            <Link href="/satellites" className="hover:opacity-85 transition">
              <span className="font-mono uppercase tracking-wider text-slate-400">Kp: </span>
              <span className="font-mono text-emerald-300">
                {sw ? (sw.estimatedKp?.toFixed(2) ?? sw.kpIndex ?? "—") : "—"}
              </span>
            </Link>
            <span className="hidden xl:inline text-[10px] font-mono text-slate-500">
              Drag globe · Scroll to zoom · Click nodes
            </span>
          </div>

          {/* Selected hub callout card */}
          {selectedHub && (
            <div className="glass-panel w-full max-w-sm rounded-xl p-4 border-cyan-400/35">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-cyan-300 text-[10px] font-mono uppercase tracking-[0.18em]">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    <span>{selectedHub.type} Node</span>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-white">
                    {selectedHub.name}, {selectedHub.country}
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    {formatCoords(selectedHub.lat, selectedHub.lng)} · {selectedHub.timezone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHub(null)}
                  aria-label="Close node details"
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">{selectedHub.summary}</p>
              <div className="mt-3 flex items-center gap-3">
                <Link
                  href={`/countries/${selectedHub.isoCode}`}
                  className="text-xs font-medium text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                >
                  Country profile <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
                <Link
                  href={`/weather?lat=${selectedHub.lat}&lng=${selectedHub.lng}&name=${encodeURIComponent(selectedHub.name)}&country=${encodeURIComponent(selectedHub.country)}`}
                  className="text-xs font-medium text-slate-300 hover:text-white"
                >
                  Live weather
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
