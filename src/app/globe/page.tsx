"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Cloud,
  Flame,
  Globe2,
  MapPin,
  Network,
  Orbit,
  Pause,
  Play,
  Search,
  Sparkles,
  ArrowRight,
  X,
} from "lucide-react";
import { GlobeViewport } from "@/components/globe/GlobeViewport";
import { GLOBE_ARCS, GLOBE_HUBS } from "@/constants/globe";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, GlobeHub, IssTelemetry, NaturalEvent } from "@/types";

export default function GlobeExplorerPage() {
  const [selectedHub, setSelectedHub] = useState<GlobeHub | null>(GLOBE_HUBS[0]);
  const [selectedEvent, setSelectedEvent] = useState<NaturalEvent | null>(null);
  const [search, setSearch] = useState("");
  const [showClouds, setShowClouds] = useState(true);
  const [showArcs, setShowArcs] = useState(true);
  const [showNightLights, setShowNightLights] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);

  const { data: issEnvelope } = useQuery<ApiEnvelope<IssTelemetry | null>>({
    queryKey: ["iss-live"],
    queryFn: async () => (await fetch("/api/space?only=iss")).json(),
    refetchInterval: 15_000,
  });

  const { data: eventsEnvelope } = useQuery<ApiEnvelope<NaturalEvent[]>>({
    queryKey: ["eonet-globe"],
    queryFn: async () => (await fetch("/api/news?type=events")).json(),
    staleTime: 5 * 60_000,
  });

  const iss = issEnvelope?.data ?? null;
  const events = eventsEnvelope?.data ?? [];
  const filteredHubs = GLOBE_HUBS.filter(
    (h) =>
      h.name.toLowerCase().includes(search.toLowerCase()) ||
      h.country.toLowerCase().includes(search.toLowerCase()) ||
      h.region.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="relative flex flex-col lg:flex-row min-h-[calc(100vh-4rem)] bg-[#03060d]">
      {/* Left Control Sidebar */}
      <aside className="z-20 w-full lg:w-[320px] xl:w-[340px] border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#040914]/90 backdrop-blur-xl p-4 flex flex-col gap-4 max-h-none lg:max-h-[calc(100vh-4rem)] lg:overflow-y-auto">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-bold tracking-wide text-white flex items-center gap-2">
              <Globe2 className="h-5 w-5 text-cyan-400" aria-hidden="true" />
              Earth Explorer
            </h1>
            <ProvenanceBadge status={iss || events.length > 0 ? "LIVE" : "SAMPLE"} />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Interactive 3D planet with reference hubs, public orbital ISS position, and NASA EONET events.
          </p>
        </div>

        {/* Layer toggles */}
        <div className="glass-panel rounded-xl p-3">
          <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400 mb-2.5">
            Visualization Layers
          </p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: "Clouds", icon: Cloud, active: showClouds, toggle: () => setShowClouds((v) => !v) },
              { label: "Link Arcs", icon: Network, active: showArcs, toggle: () => setShowArcs((v) => !v) },
              { label: "City Lights", icon: Sparkles, active: showNightLights, toggle: () => setShowNightLights((v) => !v) },
              { label: "Live Events", icon: Flame, active: showEvents, toggle: () => setShowEvents((v) => !v) },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.toggle}
                  aria-pressed={item.active}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition",
                    item.active
                      ? "border-cyan-400/45 bg-cyan-400/12 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            aria-pressed={autoRotate}
            className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/40"
          >
            {autoRotate ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{autoRotate ? "Pause Auto-Rotate" : "Resume Auto-Rotate"}</span>
          </button>
        </div>

        {/* ISS Live Telemetry */}
        <div className="glass-panel rounded-xl p-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.2em] text-sky-300">
              <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
              ISS Live Position
            </span>
            <ProvenanceBadge status={iss ? "LIVE" : "UNAVAILABLE"} />
          </div>
          {iss ? (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <div>
                <span className="block text-[10px] text-slate-500">Coords</span>
                <span className="text-white">{formatCoords(iss.latitude, iss.longitude)}</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Altitude</span>
                <span className="text-cyan-300">{iss.altitudeKm.toFixed(1)} km</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Velocity</span>
                <span className="text-white">{Math.round(iss.velocityKmh).toLocaleString()} km/h</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Visibility</span>
                <span className="capitalize text-emerald-300">{iss.visibility}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Waiting for WhereTheISS telemetry…</p>
          )}
        </div>

        {/* Search hubs */}
        <div className="flex flex-col gap-2">
          <label htmlFor="hub-search" className="text-[10px] font-mono uppercase tracking-[0.2em] text-slate-400">
            Fly To Reference Node ({filteredHubs.length})
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <input
              id="hub-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city, country, region…"
              className="w-full rounded-lg border border-white/12 bg-black/40 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400"
            />
          </div>
          <div className="space-y-1 max-h-[260px] overflow-y-auto pr-1">
            {filteredHubs.map((hub) => {
              const active = selectedHub?.id === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => {
                    setSelectedEvent(null);
                    setSelectedHub(hub);
                  }}
                  className={cn(
                    "w-full text-left rounded-lg border px-3 py-2 transition flex items-center justify-between gap-2",
                    active
                      ? "border-cyan-400/50 bg-cyan-400/12 text-white"
                      : "border-transparent bg-white/[0.02] text-slate-300 hover:bg-white/[0.06]"
                  )}
                >
                  <div>
                    <p className="text-xs font-medium">{hub.name}</p>
                    <p className="text-[11px] text-slate-400">{hub.country}</p>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-cyan-400/80">{hub.type}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main 3D Viewport */}
      <div className="relative flex-1 min-h-[540px] lg:min-h-[calc(100vh-4rem)]">
        <GlobeViewport
          hubs={GLOBE_HUBS}
          arcs={GLOBE_ARCS}
          events={events}
          iss={iss}
          selectedHub={selectedHub}
          onSelectHub={(h) => {
            setSelectedEvent(null);
            setSelectedHub(h);
          }}
          onSelectEvent={(e) => {
            setSelectedHub(null);
            setSelectedEvent(e);
          }}
          showClouds={showClouds}
          showArcs={showArcs}
          showNightLights={showNightLights}
          showEvents={showEvents}
          autoRotate={autoRotate}
          className="h-full w-full absolute inset-0"
        />

        {/* Selected Node or Natural Event Inspector */}
        {(selectedHub || selectedEvent) && (
          <div className="absolute bottom-5 right-5 z-20 w-[calc(100%-2.5rem)] max-w-sm glass-panel rounded-2xl p-5 border-cyan-400/35">
            {selectedHub ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {selectedHub.type} Node · {selectedHub.region}
                    </span>
                    <h2 className="mt-1 text-lg font-bold text-white">
                      {selectedHub.name}, {selectedHub.country}
                    </h2>
                    <p className="font-mono text-[11px] text-slate-400">
                      {formatCoords(selectedHub.lat, selectedHub.lng)} · {selectedHub.timezone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedHub(null)}
                    aria-label="Close inspector"
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-300">{selectedHub.summary}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href={`/countries/${selectedHub.isoCode}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-[#020814] hover:bg-cyan-300"
                  >
                    Country Profile <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    href={`/weather?lat=${selectedHub.lat}&lng=${selectedHub.lng}&name=${encodeURIComponent(selectedHub.name)}&country=${encodeURIComponent(selectedHub.country)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:border-cyan-400/40"
                  >
                    Live Weather
                  </Link>
                </div>
              </>
            ) : selectedEvent ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <ProvenanceBadge status="LIVE" source="NASA EONET v3" />
                    <h2 className="mt-2 text-base font-bold text-white">{selectedEvent.title}</h2>
                    <p className="mt-0.5 font-mono text-[11px] text-amber-300">
                      {selectedEvent.category} · {formatRelativeTime(selectedEvent.date)}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {formatCoords(selectedEvent.lat, selectedEvent.lng)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(null)}
                    aria-label="Close event details"
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {selectedEvent.sourceUrl && (
                  <a
                    href={selectedEvent.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                  >
                    View NASA/agency source <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </>
            ) : null}
          </div>
        )}

        {/* Legend pill */}
        <div className="absolute top-4 left-4 z-10 hidden sm:flex items-center gap-4 rounded-full border border-white/10 bg-[#040914]/80 px-4 py-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-300 backdrop-blur-md">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cyan-400" /> Hubs</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rotate-45 bg-rose-400" /> Natural Events</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 bg-sky-200" /> Live ISS</span>
        </div>
      </div>
    </div>
  );
}
