"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Bot,
  CloudSun,
  Command,
  Globe2,
  Loader2,
  MapPin,
  Newspaper,
  Orbit,
  Radar,
  Search,
  User,
  X,
  ArrowRight,
  Info,
} from "lucide-react";
import { GLOBE_HUBS } from "@/constants/globe";
import { cn } from "@/lib/utilities/cn";
import type { LocationResult, LocationSearchResponse } from "@/types";

interface ActionItem {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  group: "Pages" | "Hubs" | "Saved";
  icon: typeof Globe2;
}

const PAGE_ACTIONS: ActionItem[] = [
  { id: "p-home", label: "Overview", subtitle: "Cinematic 3D Earth homepage", href: "/", group: "Pages", icon: Globe2 },
  { id: "p-globe", label: "3D Earth Explorer", subtitle: "Globe, satellite & street maps", href: "/globe", group: "Pages", icon: Globe2 },
  { id: "p-dash", label: "Global Intelligence", subtitle: "Command center & live KPIs", href: "/dashboard", group: "Pages", icon: Radar },
  { id: "p-countries", label: "Countries", subtitle: "Profiles, density, UN & World Bank", href: "/countries", group: "Pages", icon: MapPin },
  { id: "p-news", label: "Live News & Events", subtitle: "RSS feeds & NASA EONET alerts", href: "/news", group: "Pages", icon: Newspaper },
  { id: "p-seismic", label: "Seismic Activity (USGS)", subtitle: "Live earthquakes & tsunami flags", href: "/news?tab=seismic", group: "Pages", icon: Radar },
  { id: "p-weather", label: "Global Hub Weather & Radar", subtitle: "16 hubs, moving clouds & RainViewer", href: "/weather", group: "Pages", icon: CloudSun },
  { id: "p-compare", label: "Compare Locations", subtitle: "Geodesic route, weather & flight est", href: "/compare", group: "Pages", icon: ArrowRight },
  { id: "p-sat", label: "Satellites & Space", subtitle: "ISS track, NOAA Kp & launches", href: "/satellites", group: "Pages", icon: Orbit },
  { id: "p-analytics", label: "Analytics Center", subtitle: "Any-country CO₂/GDP charts & CSV", href: "/analytics", group: "Pages", icon: BarChart3 },
  { id: "p-ai", label: "AI Intelligence Assistant", subtitle: "Multi-domain grounded analyst chat", href: "/assistant", group: "Pages", icon: Bot },
  { id: "p-about", label: "About & Data Sources", subtitle: "Methodology & open APIs", href: "/about", group: "Pages", icon: Info },
  { id: "p-auth", label: "Account & Watchlist", subtitle: "Login, sync & saved items", href: "/auth", group: "Pages", icon: User },
];

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoResults, setGeoResults] = useState<LocationResult[]>([]);
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            try {
              const raw = JSON.parse(localStorage.getItem("atlas_saved_countries") ?? "[]");
              setSavedCodes(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
            } catch {
              setSavedCodes([]);
            }
          }
          return next;
        });
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Auto-focus search input when opened
  useEffect(() => {
    if (open) {
      const id = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(id);
    }
    abortRef.current?.abort();
  }, [open]);

  // Live debounced precision location lookup when query >= 3 chars
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 3) {
      return;
    }
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setGeoLoading(true);
      try {
        const res = await fetch(`/api/location/search?q=${encodeURIComponent(q)}&limit=5`, {
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as LocationSearchResponse;
        if (!ctrl.signal.aborted) {
          setGeoResults(json.results.slice(0, 5));
        }
      } catch {
        // ignore abort/network error inside palette
      } finally {
        if (!ctrl.signal.aborted) setGeoLoading(false);
      }
    }, 340);

    return () => clearTimeout(timer);
  }, [query, open]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const saved: ActionItem[] = savedCodes.map((code) => ({
      id: `saved-${code}`,
      label: `${code} Watchlist Profile`,
      subtitle: "Saved country",
      href: `/countries/${code}`,
      group: "Saved",
      icon: MapPin,
    }));

    const hubs: ActionItem[] = GLOBE_HUBS.map((h) => ({
      id: `hub-${h.id}`,
      label: `${h.name}, ${h.country}`,
      subtitle: `${h.type} node · ${h.region}`,
      href: `/globe?lat=${h.lat}&lng=${h.lng}&name=${encodeURIComponent(h.name)}`,
      group: "Hubs",
      icon: Globe2,
    }));

    const all = [...saved, ...PAGE_ACTIONS, ...hubs];
    if (!q) return [...saved.slice(0, 4), ...PAGE_ACTIONS, ...hubs.slice(0, 3)];
    return all
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [query, savedCodes]);

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    setGeoResults([]);
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          try {
            const raw = JSON.parse(localStorage.getItem("atlas_saved_countries") ?? "[]");
            setSavedCodes(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
          } catch {
            setSavedCodes([]);
          }
          setOpen(true);
        }}
        aria-label="Open command palette"
        className="hidden lg:inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
      >
        <Search className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
        <span className="text-[11px] text-slate-400">Jump…</span>
        <kbd className="inline-flex items-center gap-0.5 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          <Command className="h-2.5 w-2.5" aria-hidden="true" />K
        </kbd>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ATLAS PRIME command palette"
          className="fixed inset-0 z-[100] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#050c1d]/98 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
              <Search className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  const v = e.target.value;
                  setQuery(v);
                  if (v.trim().length < 3) setGeoResults([]);
                }}
                placeholder="Jump to a page, country, village, road, or PIN code (e.g. 520001)…"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              {geoLoading && <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-label="Searching locations" />}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close command palette"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-2 space-y-3">
              {/* Live geocoded places */}
              {geoResults.length > 0 && (
                <div>
                  <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-400">
                    Global Locations (Live)
                  </p>
                  <div className="space-y-0.5">
                    {geoResults.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() =>
                          go(`/globe?lat=${loc.lat}&lng=${loc.lng}&name=${encodeURIComponent(loc.name)}`)
                        }
                        className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-cyan-400/12 transition"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-cyan-300" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{loc.name}</p>
                            <p className="text-[11px] text-slate-400 truncate">{loc.formattedAddress}</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9px] text-cyan-200">
                          {loc.precisionLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Navigation & Hubs */}
              <div>
                <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-[0.18em] text-slate-500">
                  Navigation &amp; Reference Nodes
                </p>
                {filteredItems.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-500">No quick commands matched.</p>
                ) : (
                  <div className="space-y-0.5">
                    {filteredItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => go(item.href)}
                          className={cn(
                            "w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/[0.06] transition"
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="h-7 w-7 shrink-0 rounded-lg border border-white/10 bg-white/[0.03] flex items-center justify-center text-cyan-300">
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-white truncate">{item.label}</p>
                              <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[9px] uppercase text-slate-500">{item.group}</span>
                            <ArrowRight className="h-3 w-3 text-slate-500" aria-hidden="true" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-white/[0.08] bg-[#030712] px-4 py-2 flex items-center justify-between text-[10px] font-mono text-slate-500">
              <span>Press Ctrl+K / ⌘K anytime</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
