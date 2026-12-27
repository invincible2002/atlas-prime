"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Bookmark, BookmarkCheck, CloudSun, Flame, Newspaper, Orbit, Search } from "lucide-react";
import { NEWS_CATEGORIES } from "@/constants/globe";
import { ProvenanceBadge } from "@/components/ui/ProvenanceBadge";
import { WorldMap } from "@/components/maps/WorldMap";
import { formatCoords, formatRelativeTime } from "@/lib/utilities/format";
import { fetchSyncedBookmarks, getLocalBookmarks, toggleBookmarkArticle } from "@/lib/supabase/sync";
import { cn } from "@/lib/utilities/cn";
import type { ApiEnvelope, NaturalEvent, NewsItem } from "@/types";

export default function NewsPage() {
  const [tab, setTab] = useState<"news" | "events">("news");
  const [category, setCategory] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [bookmarks, setBookmarks] = useState<string[]>(() => getLocalBookmarks());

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

  const { data, isLoading, isError } = useQuery<{
    news: ApiEnvelope<NewsItem[]>;
    events: ApiEnvelope<NaturalEvent[]>;
  }>({
    queryKey: ["news-events", category, search],
    queryFn: async () => {
      const qs = new URLSearchParams({ category, q: search });
      return (await fetch(`/api/news?${qs.toString()}`)).json();
    },
    staleTime: 3 * 60_000,
  });

  const newsItems = data?.news.data ?? [];
  const events = data?.events.data ?? [];

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Live Data Feeds
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight">
            Global News & Natural Events
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Aggregated directly from verified public RSS feeds and NASA EONET v3 — zero fabricated articles or sources.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
        <div className="inline-flex rounded-xl border border-white/10 bg-[#050c1a] p-1">
          <button
            type="button"
            onClick={() => setTab("news")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition",
              tab === "news" ? "bg-cyan-400/15 text-cyan-200 border border-cyan-400/35" : "text-slate-400 hover:text-white"
            )}
          >
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" /> News Feed ({newsItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("events")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition",
              tab === "events" ? "bg-amber-400/15 text-amber-200 border border-amber-400/35" : "text-slate-400 hover:text-white"
            )}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Natural Events ({events.length})
          </button>
        </div>

        <ProvenanceBadge
          status={tab === "news" ? (data?.news.meta.status ?? "SAMPLE") : (data?.events.meta.status ?? "SAMPLE")}
          source={tab === "news" ? data?.news.meta.source : "NASA EONET v3"}
        />
      </div>

      {tab === "news" ? (
        <>
          <div className="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row gap-3 justify-between lg:items-center">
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

            <div className="flex flex-wrap gap-1.5">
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
                        <span className="rounded border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-cyan-300">
                          {item.category}
                        </span>
                        <span className="text-slate-400">{formatRelativeTime(item.publishedAt)}</span>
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
                          rel="noreferrer"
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
      ) : (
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
      )}
    </div>
  );
}
