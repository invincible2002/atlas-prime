"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Bot,
  CloudSun,
  Command,
  Crosshair,
  Globe2,
  Info,
  Loader2,
  MapPin,
  Newspaper,
  Orbit,
  Radar,
  Search,
  User,
  X,
} from "lucide-react";
import { GLOBE_HUBS } from "@/constants/globe";
import { cn } from "@/lib/utilities/cn";
import type { LocationResult, LocationSearchResponse } from "@/types";

interface ActionItem {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  group: "Coordinates" | "Locations" | "Saved" | "Pages" | "Hubs";
  icon: typeof Globe2;
  badge?: string;
}

const PAGE_ACTIONS: ActionItem[] = [
  { id: "p-home", label: "Overview", subtitle: "Cinematic 3D Earth homepage", href: "/", group: "Pages", icon: Globe2 },
  { id: "p-globe", label: "3D Earth Explorer", subtitle: "Globe, satellite & street maps", href: "/globe", group: "Pages", icon: Globe2 },
  { id: "p-dash", label: "Global Intelligence", subtitle: "Command center & live KPIs", href: "/dashboard", group: "Pages", icon: Radar },
  { id: "p-countries", label: "Countries", subtitle: "Profiles, density, UN & World Bank", href: "/countries", group: "Pages", icon: MapPin },
  { id: "p-news", label: "Live News & Events", subtitle: "RSS feeds & NASA EONET alerts", href: "/news", group: "Pages", icon: Newspaper },
  { id: "p-seismic", label: "Seismic Activity (USGS)", subtitle: "Live earthquakes & tsunami flags", href: "/news?tab=seismic", group: "Pages", icon: Radar },
  { id: "p-weather", label: "Global Hub Weather & Radar", subtitle: "48 world cities, moving clouds & RainViewer", href: "/weather", group: "Pages", icon: CloudSun },
  { id: "p-compare", label: "Compare Locations", subtitle: "Geodesic route, weather & flight est", href: "/compare", group: "Pages", icon: ArrowLeftRight },
  { id: "p-sat", label: "Satellites & Space", subtitle: "ISS track, NOAA Kp & launches", href: "/satellites", group: "Pages", icon: Orbit },
  { id: "p-analytics", label: "Analytics Center", subtitle: "Any-country CO₂/GDP charts & CSV", href: "/analytics", group: "Pages", icon: BarChart3 },
  { id: "p-ai", label: "AI Intelligence Assistant", subtitle: "Multi-domain grounded analyst chat", href: "/assistant", group: "Pages", icon: Bot },
  { id: "p-about", label: "About & Data Sources", subtitle: "Methodology & open APIs", href: "/about", group: "Pages", icon: Info },
  { id: "p-settings", label: "Preferences & Alert Rules", subtitle: "Defaults, home city & notifications", href: "/settings", group: "Pages", icon: Info },
  { id: "p-auth", label: "Account & Watchlist", subtitle: "Login, sync & saved items", href: "/auth", group: "Pages", icon: User },
];

function parseCoordinatePair(input: string): { lat: number; lng: number } | null {
  const m = input.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }
  return { lat, lng };
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoResults, setGeoResults] = useState<LocationResult[]>([]);
  const [savedCodes, setSavedCodes] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const abortRef = useRef<AbortController | null>(null);

  const loadSaved = () => {
    try {
      const raw = JSON.parse(localStorage.getItem("atlas_saved_countries") ?? "[]");
      setSavedCodes(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch {
      setSavedCodes([]);
    }
  };

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            loadSaved();
            setActiveIndex(0);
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

  const parsedCoords = useMemo(() => parseCoordinatePair(query), [query]);

  // Live debounced precision location lookup when query >= 3 chars and not raw coordinates
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 3 || parseCoordinatePair(q)) {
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

  const flatItems = useMemo<ActionItem[]>(() => {
    const q = query.trim().toLowerCase();

    const coordActions: ActionItem[] = parsedCoords
      ? [
          {
            id: "coord-globe",
            label: `Inspect ${parsedCoords.lat.toFixed(4)}°, ${parsedCoords.lng.toFixed(4)}° on 3D Globe`,
            subtitle: "Fly directly to these exact coordinates",
            href: `/globe?lat=${parsedCoords.lat}&lng=${parsedCoords.lng}`,
            group: "Coordinates",
            icon: Crosshair,
            badge: "Exact Coords",
          },
          {
            id: "coord-weather",
            label: `Live Weather & Radar at ${parsedCoords.lat.toFixed(4)}°, ${parsedCoords.lng.toFixed(4)}°`,
            subtitle: "Open-Meteo telemetry & precipitation radar",
            href: `/weather?lat=${parsedCoords.lat}&lng=${parsedCoords.lng}&name=${encodeURIComponent(`${parsedCoords.lat.toFixed(3)}, ${parsedCoords.lng.toFixed(3)}`)}`,
            group: "Coordinates",
            icon: CloudSun,
            badge: "Radar",
          },
          {
            id: "coord-compare",
            label: `Compare from ${parsedCoords.lat.toFixed(4)}°, ${parsedCoords.lng.toFixed(4)}°`,
            subtitle: "Measure distance, bearing & forecast vs another city",
            href: `/compare?aLat=${parsedCoords.lat}&aLng=${parsedCoords.lng}&aName=${encodeURIComponent(`${parsedCoords.lat.toFixed(3)}, ${parsedCoords.lng.toFixed(3)}`)}`,
            group: "Coordinates",
            icon: ArrowLeftRight,
            badge: "Compare",
          },
        ]
      : [];

    const liveLocItems: ActionItem[] = geoResults.map((loc) => ({
      id: `loc-${loc.id}`,
      label: loc.name,
      subtitle: loc.formattedAddress,
      href: `/globe?lat=${loc.lat}&lng=${loc.lng}&name=${encodeURIComponent(loc.name)}`,
      group: "Locations",
      icon: MapPin,
      badge: loc.precisionLabel,
    }));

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

    const navMatches = !q
      ? [...saved.slice(0, 4), ...PAGE_ACTIONS, ...hubs.slice(0, 3)]
      : [...saved, ...PAGE_ACTIONS, ...hubs]
          .filter(
            (item) =>
              item.label.toLowerCase().includes(q) ||
              item.subtitle.toLowerCase().includes(q)
          )
          .slice(0, 12);

    return [...coordActions, ...liveLocItems, ...navMatches];
  }, [query, parsedCoords, geoResults, savedCodes]);

  const safeActive = flatItems.length > 0 ? Math.min(activeIndex, flatItems.length - 1) : 0;

  useEffect(() => {
    itemRefs.current[safeActive]?.scrollIntoView({ block: "nearest" });
  }, [safeActive]);

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
    setGeoResults([]);
    router.push(href);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatItems.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % flatItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatItems[safeActive];
      if (target) go(target.href);
    }
  };

  const renderGroup = (groupName: ActionItem["group"], heading: string, accentClass: string) => {
    const rows = flatItems
      .map((item, idx) => ({ item, idx }))
      .filter((entry) => entry.item.group === groupName);
    if (rows.length === 0) return null;

    return (
      <div key={groupName}>
        <p className={cn("px-2.5 pb-1 text-[10px] font-mono uppercase tracking-[0.18em]", accentClass)}>
          {heading}
        </p>
        <div className="space-y-0.5">
          {rows.map(({ item, idx }) => {
            const Icon = item.icon;
            const active = idx === safeActive;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => go(item.href)}
                aria-selected={active}
                role="option"
                className={cn(
                  "w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition",
                  active
                    ? "bg-cyan-400/16 border border-cyan-400/35"
                    : "border border-transparent hover:bg-white/[0.06]"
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
                  {item.badge ? (
                    <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9px] text-cyan-200">
                      {item.badge}
                    </span>
                  ) : (
                    <span className="font-mono text-[9px] uppercase text-slate-500">{item.group}</span>
                  )}
                  <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          loadSaved();
          setActiveIndex(0);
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
                onKeyDown={handleInputKeyDown}
                onChange={(e) => {
                  const v = e.target.value;
                  setQuery(v);
                  setActiveIndex(0);
                  if (v.trim().length < 3 || parseCoordinatePair(v)) setGeoResults([]);
                }}
                placeholder="Jump to a page, PIN code, village, or lat, lng (e.g. 16.51, 80.62)…"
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

            <div
              role="listbox"
              aria-label="Command palette results"
              className="max-h-[420px] overflow-y-auto p-2 space-y-3"
            >
              {flatItems.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-slate-500">No quick commands matched.</p>
              ) : (
                <>
                  {renderGroup("Coordinates", "Direct Coordinates Detected", "text-emerald-400")}
                  {renderGroup("Locations", "Global Locations (Live)", "text-cyan-400")}
                  {renderGroup("Saved", "Saved Watchlist", "text-amber-300")}
                  {renderGroup("Pages", "Navigation & Modules", "text-slate-500")}
                  {renderGroup("Hubs", "Global Reference Nodes", "text-sky-400")}
                </>
              )}
            </div>

            <div className="border-t border-white/[0.08] bg-[#030712] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500">
              <span>↑↓ Navigate · ↵ Open · Esc Close</span>
              <span>Ctrl+K / ⌘K anytime</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
