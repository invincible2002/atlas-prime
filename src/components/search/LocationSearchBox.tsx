"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utilities/cn";
import type { LocationPrecision, LocationResult, LocationSearchResponse } from "@/types";

const PRECISION_STYLE: Record<LocationPrecision, string> = {
  COORDINATES: "border-cyan-400/40 bg-cyan-500/15 text-cyan-200",
  EXACT_ADDRESS: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  LANDMARK_BUILDING: "border-emerald-400/35 bg-emerald-500/10 text-emerald-300",
  STREET_ROAD: "border-sky-400/40 bg-sky-500/15 text-sky-200",
  VILLAGE_CENTROID: "border-amber-400/40 bg-amber-500/12 text-amber-200",
  LOCALITY_NEIGHBOURHOOD: "border-amber-400/35 bg-amber-500/10 text-amber-200",
  POSTAL_CODE: "border-indigo-400/40 bg-indigo-500/15 text-indigo-200",
  ADMINISTRATIVE: "border-slate-400/35 bg-slate-500/12 text-slate-300",
  APPROXIMATE: "border-rose-400/35 bg-rose-500/10 text-rose-200",
};

const QUICK_EXAMPLES = [
  "Araku Valley, Andhra Pradesh",
  "520001",
  "MG Road, Vijayawada",
  "Tirumala Temple, AP",
  "16.5062, 80.6480",
  "Shibuya Crossing, Tokyo",
];

const LANGUAGES = [
  { code: "en", label: "EN" },
  { code: "te", label: "తెలుగు" },
  { code: "hi", label: "हिन्दी" },
  { code: "", label: "Auto" },
];

// Simple client-side cache to avoid redundant network hits while typing/re-selecting
const clientCache = new Map<string, LocationSearchResponse>();

interface LocationSearchBoxProps {
  onSelect: (result: LocationResult) => void;
  placeholder?: string;
  compact?: boolean;
  showExamples?: boolean;
  inlineDropdown?: boolean;
  className?: string;
}

export function LocationSearchBox({
  onSelect,
  placeholder = "Search country, village, mandal, street, landmark, PIN code, or lat, lng…",
  compact = false,
  showExamples = true,
  inlineDropdown = false,
  className,
}: LocationSearchBoxProps) {
  const [query, setQuery] = useState("");
  const [lang, setLang] = useState("en");
  const [indiaOnly, setIndiaOnly] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<LocationSearchResponse | null>(null);
  const [activeIdx, setActiveIdx] = useState(-1);

  const abortRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressNextSearchRef = useRef(false);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open && activeIdx >= 0 && optionRefs.current[activeIdx]) {
      optionRefs.current[activeIdx]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIdx, open]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Debounced multi-provider search with AbortController & client cache
  useEffect(() => {
    if (suppressNextSearchRef.current) {
      suppressNextSearchRef.current = false;
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      abortRef.current?.abort();
      return;
    }

    const cacheKey = `${q.toLowerCase()}|${lang}|${indiaOnly ? "in" : ""}`;
    const timer = setTimeout(async () => {
      const cached = clientCache.get(cacheKey);
      if (cached) {
        setResponse(cached);
        setError(null);
        setLoading(false);
        setOpen(true);
        setActiveIdx(cached.results.length > 0 ? 0 : -1);
        return;
      }

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);
      setOpen(true);

      try {
        const params = new URLSearchParams({ q, limit: "12" });
        if (lang) params.set("lang", lang);
        if (indiaOnly) params.set("country", "in");

        const res = await fetch(`/api/location/search?${params.toString()}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          throw new Error(errJson?.error || `Search error (HTTP ${res.status})`);
        }
        const data = (await res.json()) as LocationSearchResponse;
        clientCache.set(cacheKey, data);
        if (clientCache.size > 60) {
          const first = clientCache.keys().next().value;
          if (first) clientCache.delete(first);
        }
        setResponse(data);
        setActiveIdx(data.results.length > 0 ? 0 : -1);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Location search failed.");
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 320);

    return () => {
      clearTimeout(timer);
    };
  }, [query, lang, indiaOnly]);

  const handleChoose = (item: LocationResult) => {
    abortRef.current?.abort();
    suppressNextSearchRef.current = true;
    setOpen(false);
    setLoading(false);
    setQuery(item.name);
    onSelect(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const items = response?.results ?? [];
    if (!open || items.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter" && activeIdx >= 0 && items[activeIdx]) {
      e.preventDefault();
      handleChoose(items[activeIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const results = response?.results ?? [];

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <div className="space-y-2">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-cyan-400" aria-hidden="true" />
          <label htmlFor="precision-location-input" className="visually-hidden">
            Precision global location search
          </label>
          <input
            id="precision-location-input"
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="precision-location-listbox"
            aria-autocomplete="list"
            autoComplete="off"
            value={query}
            onFocus={() => {
              if (results.length > 0 || response?.limitationNote) setOpen(true);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim().length < 2) {
                setResponse(null);
                setError(null);
                setLoading(false);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className={cn(
              "w-full rounded-xl border border-cyan-400/30 bg-[#040a18]/92 pl-10 pr-20 text-white placeholder:text-slate-500 backdrop-blur-xl transition focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/20",
              compact ? "py-2 text-xs" : "py-3 text-sm"
            )}
          />

          <div className="absolute right-2 flex items-center gap-1">
            {loading && <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-label="Searching locations" />}
            {query && !loading && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setResponse(null);
                  setOpen(false);
                }}
                aria-label="Clear search"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Language & India precision toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
          <div className="flex items-center gap-1">
            {LANGUAGES.map((l) => (
              <button
                key={l.label}
                type="button"
                onClick={() => setLang(l.code)}
                aria-pressed={lang === l.code}
                className={cn(
                  "rounded-md border px-2 py-0.5 transition",
                  lang === l.code
                    ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.02] text-slate-400 hover:text-white"
                )}
              >
                {l.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIndiaOnly((v) => !v)}
            aria-pressed={indiaOnly}
            className={cn(
              "rounded-md border px-2 py-0.5 transition",
              indiaOnly
                ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                : "border-white/10 bg-white/[0.02] text-slate-400 hover:text-white"
            )}
          >
            {indiaOnly ? "🇮🇳 India Focus ON" : "Global Scope"}
          </button>
        </div>

        {showExamples && !open && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {QUICK_EXAMPLES.slice(0, compact ? 4 : 6).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setQuery(ex);
                  setOpen(true);
                }}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-mono text-slate-400 hover:border-cyan-400/40 hover:text-cyan-200 transition"
              >
                {ex}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Dropdown */}
      {open && (loading || error || response) && (
        <div
          id="precision-location-listbox"
          role="listbox"
          aria-label="Matching locations"
          className={cn(
            "overflow-y-auto overscroll-contain rounded-2xl border border-cyan-400/30 bg-[#050d1e]/98 shadow-2xl backdrop-blur-2xl",
            inlineDropdown
              ? "relative mt-2 w-full max-h-[300px]"
              : "absolute left-0 right-0 top-[calc(100%+8px)] z-[60] max-h-[min(380px,55vh)]"
          )}
        >
          {results.length > 0 && (
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.08] bg-[#040a18]/96 px-4 py-1.5 text-[10px] font-mono text-slate-400 backdrop-blur-sm">
              <span>{results.length} matching location{results.length === 1 ? "" : "s"}</span>
              {results.length > 3 && <span className="text-cyan-300/85">Scroll for more ↓</span>}
            </div>
          )}

          {error && (
            <div role="alert" className="p-4 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {response?.detectedPinCode && (
            <div className="border-b border-white/[0.07] bg-indigo-500/10 px-4 py-2 text-[11px] font-mono text-indigo-200 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              <span>Indian PIN Code detected ({response.detectedPinCode}) — cross-checked with India Post API</span>
            </div>
          )}

          {response?.limitationNote && (
            <div className="border-b border-white/[0.07] bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200 leading-relaxed flex items-start gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
              <span>{response.limitationNote}</span>
            </div>
          )}

          {loading && results.length === 0 && (
            <div className="p-5 text-center text-xs font-mono text-cyan-300">
              Querying Nominatim, Photon & India Post PIN databases…
            </div>
          )}

          {results.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                optionRefs.current[idx] = el;
              }}
              type="button"
              role="option"
              aria-selected={idx === activeIdx}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => handleChoose(item)}
              className={cn(
                "w-full text-left px-4 py-3 border-b border-white/[0.05] last:border-b-0 transition flex flex-col gap-1.5",
                idx === activeIdx ? "bg-cyan-400/12" : "hover:bg-white/[0.04]"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-cyan-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{item.name}</p>
                    <p className="text-[11px] text-slate-400 line-clamp-2">{item.formattedAddress}</p>
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider whitespace-nowrap",
                    PRECISION_STYLE[item.precision]
                  )}
                >
                  {item.precisionLabel}
                </span>
              </div>

              <div className="pl-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-400">
                {item.mandal && <span>Mandal: <span className="text-slate-200">{item.mandal}</span></span>}
                {item.district && <span>Dist: <span className="text-slate-200">{item.district}</span></span>}
                {item.postalCode && <span>PIN: <span className="text-cyan-300">{item.postalCode}</span></span>}
                <span>
                  {item.lat.toFixed(5)}°, {item.lng.toFixed(5)}°
                </span>
                <span className="text-slate-500">· {item.source}</span>
              </div>

              {item.limitationNote && (
                <p className="pl-5 text-[10px] text-amber-300/90">{item.limitationNote}</p>
              )}
            </button>
          ))}

          {/* Provider Status Footer */}
          {response?.providersStatus && (
            <div className="border-t border-white/[0.08] bg-[#030712] px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] font-mono text-slate-400">
              <span className="uppercase tracking-wider text-slate-500">Sources:</span>
              {response.providersStatus.map((ps) => (
                <span key={ps.provider} className="inline-flex items-center gap-1">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      ps.status === "LIVE"
                        ? "bg-emerald-400"
                        : ps.status === "RATE_LIMITED"
                          ? "bg-amber-400"
                          : ps.status === "SKIPPED"
                            ? "bg-slate-500"
                            : "bg-rose-400"
                    )}
                  />
                  <span>
                    {ps.provider}: {ps.status === "LIVE" ? `${ps.resultCount}` : ps.status}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
