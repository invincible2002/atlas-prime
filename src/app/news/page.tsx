"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  CloudSun,
  Flame,
  Globe2,
  Newspaper,
  Orbit,
  RefreshCw,
  Search,
} from "lucide-react";
import { NEWS_CATEGORIES } from "@/constants/globe";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { WorldMap } from "@/components/maps/WorldMap";
import { useAutoRefreshCountdown } from "@/hooks/useAutoRefreshCountdown";
import { formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { fetchSyncedBookmarks, getLocalBookmarks, toggleBookmarkArticle } from "@/lib/supabase/sync";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, EarthquakeEvent, NaturalEvent, NewsItem } from "@/types";

const REFRESH_INTERVAL_MS = 20_000; // 20-second live auto-refresh

function NewsContent() {
  const sp = useSearchParams();
  const router = useRouter();
  const initialTab = sp.get("tab") === "seismic" ? "seismic" : sp.get("tab") === "events" ? "events" : "news";
  const [tab, setTab] = useState<"news" | "events" | "seismic">(initialTab);
  const [category, setCategory] = useState<string>("All");
  const [newsRegion, setNewsRegion] = useState<"All" | "Global" | "India">("All");
  const [newsSource, setNewsSource] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [quakeMag, setQuakeMag] = useState<"all" | "2.5" | "4.5">("2.5");
  const [quakePeriod, setQuakePeriod] = useState<"day" | "week" | "month">("day");
  const [quakeDepth, setQuakeDepth] = useState<"all" | "shallow" | "intermediate" | "deep">("all");
  const [showPlates, setShowPlates] = useState(true);
  const [bookmarks, setBookmarks] = useState<string[]>(() => getLocalBookmarks());
  const forceNewsFreshRef = useRef(false);
  const forceQuakesFreshRef = useRef(false);

  const selectTab = (next: "news" | "events" | "seismic") => {
    setTab(next);
    router.replace(next === "news" ? "/news" : `/news?tab=${next}`, { scroll: false });
  };

  useEffect(() => {
    let active = true;
    fetchSyncedBookmarks().then((res) => {
      if (active && res.synced) setBookmarks(res.urls);
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleBookmark = async (item: NewsItem) => {
    const isCurrentlySaved = bookmarks.includes(item.url);
    const optimistic = isCurrentlySaved
      ? bookmarks.filter((x) => x !== item.url)
      : Array.from(new Set([...bookmarks, item.url]));
    setBookmarks(optimistic);
    const result = await toggleBookmarkArticle(
      {
        url: item.url,
        title: item.title,
        source: item.source,
        category: item.category,
        publishedAt: item.publishedAt,
      },
      isCurrentlySaved
    );
    setBookmarks(result.urls);
  };

  const {
    data,
    isLoading,
    isError,
    isFetching: fetchingNews,
    dataUpdatedAt: newsUpdatedAt,
    refetch: refetchNews,
  } = useQuery<{
    news: ApiEnvelope<NewsItem[]>;
    events: ApiEnvelope<NaturalEvent[]>;
  }>({
    queryKey: ["news-events", category, search],
    queryFn: async () => {
      const fresh = forceNewsFreshRef.current;
      forceNewsFreshRef.current = false;
      const qs = new URLSearchParams({ category, q: search });
      if (fresh) qs.set("fresh", "1");
      return (await fetch(`/api/news?${qs.toString()}`, { cache: "no-store" })).json();
    },
    staleTime: 10_000,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

  const {
    data: seismicEnv,
    isLoading: loadingQuakes,
    isFetching: fetchingQuakes,
    dataUpdatedAt: quakesUpdatedAt,
    refetch: refetchQuakes,
  } = useQuery<ApiEnvelope<EarthquakeEvent[]>>({
    queryKey: ["news-seismic", quakeMag, quakePeriod],
    queryFn: async () => {
      const fresh = forceQuakesFreshRef.current;
      forceQuakesFreshRef.current = false;
      const qs = new URLSearchParams({ mag: quakeMag, period: quakePeriod });
      if (fresh) qs.set("fresh", "1");
      return (await fetch(`/api/seismic?${qs.toString()}`, { cache: "no-store" })).json();
    },
    staleTime: 10_000,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

  const rawNewsItems = data?.news.data ?? [];
  const availableSources = Array.from(new Set(rawNewsItems.map((i) => i.source))).sort();
  const newsItems = rawNewsItems.filter((item) => {
    if (newsRegion !== "All" && (item.region ?? "Global") !== newsRegion) return false;
    if (newsSource !== "All" && item.source !== newsSource) return false;
    if (bookmarkedOnly && !bookmarks.includes(item.url)) return false;
    return true;
  });
  const events = data?.events.data ?? [];
  const quakes = seismicEnv?.data ?? [];
  const isRefreshing = tab === "seismic" ? fetchingQuakes : fetchingNews;
  const activeUpdatedAt = tab === "seismic" ? quakesUpdatedAt : newsUpdatedAt;
  const { countdownLabel, lastUpdatedLabel } = useAutoRefreshCountdown(
    activeUpdatedAt,
    REFRESH_INTERVAL_MS,
    isRefreshing
  );

  const handleManualRefresh = () => {
    if (tab === "seismic") {
      forceQuakesFreshRef.current = true;
      void refetchQuakes();
    } else {
      forceNewsFreshRef.current = true;
      void refetchNews();
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Live Data Feeds
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight">
            Global News, Events &amp; Seismic Activity
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Aggregated directly from verified public RSS feeds, NASA EONET v3, and the USGS Earthquake Hazards Program.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleManualRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} aria-hidden="true" />
            Refresh
          </button>
          <Link href="/weather" className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/40">
            <CloudSun className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" /> Weather
          </Link>
          <Link href="/satellites" className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400/40">
            <Orbit className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" /> Satellites
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-white/10 bg-[#050c1a] p-1 gap-1">
          <button
            type="button"
            onClick={() => selectTab("news")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition",
              tab === "news" ? "bg-cyan-400/15 text-cyan-200 border border-cyan-400/35" : "text-slate-400 hover:text-white border border-transparent"
            )}
          >
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" /> News Feed ({rawNewsItems.length})
          </button>
          <button
            type="button"
            onClick={() => selectTab("events")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition",
              tab === "events" ? "bg-amber-400/15 text-amber-200 border border-amber-400/35" : "text-slate-400 hover:text-white border border-transparent"
            )}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Natural Events ({events.length})
          </button>
          <button
            type="button"
            onClick={() => selectTab("seismic")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition",
              tab === "seismic" ? "bg-orange-500/15 text-orange-200 border border-orange-400/35" : "text-slate-400 hover:text-white border border-transparent"
            )}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" /> Seismic Activity ({quakes.length})
          </button>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5">
          <span
            className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10px] text-cyan-200"
            aria-live="polite"
          >
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Auto-refresh: 20s · Next sync {countdownLabel}
              {lastUpdatedLabel ? ` · Updated ${lastUpdatedLabel}` : ""}
            </span>
          </span>
          <ProvenanceBadge
            status={
              tab === "news"
                ? (data?.news.meta.status ?? "SAMPLE")
                : tab === "events"
                  ? (data?.events.meta.status ?? "SAMPLE")
                  : (seismicEnv?.meta.status ?? "SAMPLE")
            }
            source={
              tab === "news"
                ? data?.news.meta.source
                : tab === "events"
                  ? "NASA EONET v3"
                  : "USGS Seismic Feed"
            }
          />
        </div>
      </div>

      {tab === "news" ? (
        <>
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" aria-hidden="true" />
                <label htmlFor="news-search" className="visually-hidden">Search headlines</label>
                <input
                  id="news-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter headlines, sources, keywords…"
                  className="w-full rounded-xl border border-white/12 bg-black/40 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-white/12 bg-black/40 p-0.5 text-xs font-mono" role="group" aria-label="Filter news by region">
                  {(["All", "Global", "India"] as const).map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setNewsRegion(reg)}
                      aria-pressed={newsRegion === reg}
                      className={cn(
                        "rounded-lg px-2.5 py-1.5 transition",
                        newsRegion === reg
                          ? reg === "India"
                            ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                            : "bg-cyan-400/15 text-cyan-200 border border-cyan-400/40"
                          : "text-slate-400 hover:text-white border border-transparent"
                      )}
                    >
                      {reg}
                    </button>
                  ))}
                </div>

                <label htmlFor="news-source-filter" className="visually-hidden">
                  Filter by publisher source
                </label>
                <select
                  id="news-source-filter"
                  value={newsSource}
                  onChange={(e) => setNewsSource(e.target.value)}
                  aria-label="Filter by publisher source"
                  className="rounded-xl border border-white/12 bg-black/40 px-2.5 py-2 text-xs font-mono text-slate-200 focus:border-cyan-400"
                >
                  <option value="All">All Sources ({availableSources.length})</option>
                  {availableSources.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setBookmarkedOnly((v) => !v)}
                  aria-pressed={bookmarkedOnly}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition self-start sm:self-auto",
                    bookmarkedOnly
                      ? "border-amber-400/55 bg-amber-500/15 text-amber-200"
                      : "border-white/12 bg-white/[0.03] text-slate-300 hover:text-white"
                  )}
                >
                  <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved Only ({bookmarks.length})
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
              {NEWS_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  aria-pressed={category === cat}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition",
                    category === cat
                      ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="glass-panel rounded-2xl p-12 text-center text-sm text-slate-400">
              Fetching verified live RSS feeds…
            </div>
          ) : isError || newsItems.length === 0 ? (
            <div role="alert" className="glass-panel rounded-2xl p-12 text-center text-sm text-slate-300">
              {data?.news.meta.note ?? "No live news articles matched your filters."}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {newsItems.map((item) => {
                const isSaved = bookmarks.includes(item.url);
                return (
                  <article
                    key={item.id}
                    className="glass-panel glass-panel-hover rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.14em]">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-cyan-300">
                            {item.category}
                          </span>
                          {item.region === "India" && (
                            <span className="rounded border border-amber-400/35 bg-amber-500/12 px-1.5 py-0.5 text-amber-200">
                              India
                            </span>
                          )}
                        </div>
                        <span className="text-slate-400" title={new Date(item.publishedAt).toUTCString()}>
                          {formatRelativeTime(item.publishedAt)}
                        </span>
                      </div>
                      <h2 className="mt-3 text-base font-semibold leading-snug text-white">
                        {item.title}
                      </h2>
                      {item.summary && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-400 line-clamp-3">
                          {item.summary}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                      <span className="text-[11px] font-mono text-slate-300 truncate">{item.source}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleBookmark(item)}
                          aria-label={isSaved ? `Remove bookmark for ${item.title}` : `Bookmark ${item.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-cyan-300"
                        >
                          {isSaved ? <BookmarkCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
                        </button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                        >
                          Read <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : tab === "events" ? (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-4">
            <WorldMap
              height="380px"
              markers={events.map((e) => ({
                id: e.id,
                lat: e.lat,
                lng: e.lng,
                label: e.title,
                sublabel: `${e.category} · ${formatRelativeTime(e.date)}`,
                color: e.category.toLowerCase().includes("wildfire") ? "#fb923c" : "#f43f5e",
              }))}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {events.map((e) => (
              <div key={e.id} className="glass-panel rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
                  <span className="text-amber-300">{e.category}</span>
                  <span className="text-slate-400">{formatRelativeTime(e.date)}</span>
                </div>
                <h2 className="text-sm font-semibold text-white">{e.title}</h2>
                <p className="text-[11px] font-mono text-slate-400">{formatCoords(e.lat, e.lng)}</p>
                {e.sourceUrl && (
                  <a
                    href={e.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
                  >
                    Agency source <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              {(["all", "2.5", "4.5"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setQuakeMag(m)}
                  aria-pressed={quakeMag === m}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 transition",
                    quakeMag === m
                      ? "border-orange-400/60 bg-orange-500/15 text-orange-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {m === "all" ? "All Mags" : `M ${m}+`}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              {(["day", "week", "month"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setQuakePeriod(p)}
                  aria-pressed={quakePeriod === p}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 transition",
                    quakePeriod === p
                      ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {p === "day" ? "Past 24h" : p === "week" ? "Past 7d" : "Past 30d"}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-mono" role="group" aria-label="Filter earthquakes by depth">
              {([
                { id: "all", label: "All Depths" },
                { id: "shallow", label: "<70 km" },
                { id: "intermediate", label: "70–300 km" },
                { id: "deep", label: ">300 km" },
              ] as const).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setQuakeDepth(d.id)}
                  aria-pressed={quakeDepth === d.id}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 transition",
                    quakeDepth === d.id
                      ? "border-amber-400/55 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  )}
                >
                  {d.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowPlates((v) => !v)}
                aria-pressed={showPlates}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 transition",
                  showPlates
                    ? "border-orange-400/60 bg-orange-500/20 text-orange-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                Tectonic Plates
              </button>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4 space-y-2">
            <WorldMap
              height="380px"
              zoomOnMarkerClick
              markerClickZoom={6}
              showTectonicPlates={showPlates}
              markers={quakes
                .filter((q) => {
                  if (quakeDepth === "shallow") return q.depthKm < 70;
                  if (quakeDepth === "intermediate") return q.depthKm >= 70 && q.depthKm <= 300;
                  if (quakeDepth === "deep") return q.depthKm > 300;
                  return true;
                })
                .slice(0, 80)
                .map((q) => ({
                  id: q.id,
                  lat: q.lat,
                  lng: q.lng,
                  label: q.title,
                  sublabel: `Depth ${q.depthKm} km · ${formatRelativeTime(q.time)}`,
                  color: q.magnitude >= 5.5 ? "#ef4444" : q.magnitude >= 4.0 ? "#f97316" : "#facc15",
                }))}
            />
            <div className="flex flex-wrap items-center gap-4 text-[10px] font-mono text-slate-400">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> M 5.5+</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange-500" /> M 4.0–5.4</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-yellow-400" /> &lt; M 4.0</span>
              <span className="inline-flex items-center gap-1"><span className="h-0.5 w-4 bg-orange-400" /> PB2002 Plate Boundaries</span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl overflow-hidden">
            {loadingQuakes ? (
              <div className="p-10 text-center text-sm text-slate-400">Loading USGS seismic feed…</div>
            ) : quakes.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No earthquakes reported matching these filters.
              </div>
            ) : (
              <div tabIndex={0} role="region" aria-label="Live earthquakes table" className="atlas-table-wrapper max-h-[520px]">
                <table className="atlas-table w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono uppercase tracking-wider text-slate-400">
                      <th scope="col" className="px-4 py-3">Mag</th>
                      <th scope="col" className="px-4 py-3">Location</th>
                      <th scope="col" className="px-4 py-3 text-right">Depth</th>
                      <th scope="col" className="px-4 py-3">When</th>
                      <th scope="col" className="px-4 py-3 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {quakes
                      .filter((q) => {
                        if (quakeDepth === "shallow") return q.depthKm < 70;
                        if (quakeDepth === "intermediate") return q.depthKm >= 70 && q.depthKm <= 300;
                        if (quakeDepth === "deep") return q.depthKm > 300;
                        return true;
                      })
                      .map((q) => (
                      <tr key={q.id} className="hover:bg-orange-400/[0.05]">
                        <td className="px-4 py-3 font-mono font-bold">
                          <span
                            className={
                              q.magnitude >= 5.5
                                ? "text-rose-400"
                                : q.magnitude >= 4.0
                                  ? "text-orange-300"
                                  : "text-amber-300"
                            }
                          >
                            M {q.magnitude.toFixed(1)}
                          </span>
                        </td>
                        <th scope="row" className="px-4 py-3 font-medium text-white">
                          {q.place}
                          {q.tsunami && (
                            <span className="ml-2 rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] text-rose-200">
                              Tsunami
                            </span>
                          )}
                        </th>
                        <td className="px-4 py-3 text-right font-mono text-slate-300">{q.depthKm} km</td>
                        <td className="px-4 py-3 font-mono text-slate-400">{formatRelativeTime(q.time)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-3">
                            <Link
                              href={`/globe?lat=${q.lat}&lng=${q.lng}&name=${encodeURIComponent(q.place)}`}
                              className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200"
                            >
                              <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Map
                            </Link>
                            <a
                              href={q.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-slate-300 hover:text-white"
                            >
                              USGS <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function NewsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1440px] px-4 py-16 text-center text-sm text-slate-400">Loading live data feeds…</div>}>
      <NewsContent />
    </Suspense>
  );
}
