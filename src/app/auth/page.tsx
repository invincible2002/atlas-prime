"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bookmark, CloudSun, Download, Globe2, KeyRound, LogOut, ShieldCheck, User, X } from "lucide-react";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { User as SupabaseUser } from "@supabase/supabase-js";

interface SavedWeatherCity {
  name: string;
  country?: string;
  lat: number;
  lng: number;
}

export default function AuthPage() {
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [savedCountries, setSavedCountries] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem("atlas_saved_countries") ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const [bookmarks, setBookmarks] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem("atlas_bookmarks") ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const [weatherCities, setWeatherCities] = useState<SavedWeatherCity[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(localStorage.getItem("atlas_weather_favorites_v1") ?? "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const client = createSupabaseBrowserClient();
    if (!client) return;
    let active = true;
    const syncLists = async () => {
      const { fetchSyncedCountries, fetchSyncedBookmarks } = await import("@/lib/supabase/sync");
      const [cRes, bRes] = await Promise.all([fetchSyncedCountries(), fetchSyncedBookmarks()]);
      if (!active) return;
      setSavedCountries(cRes.codes);
      setBookmarks(bRes.urls);
    };
    client.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      if (data.user) syncLists();
    });
    const { data: sub } = client.auth.onAuthStateChange((_ev, session) => {
      setUser(session?.user ?? null);
      if (session?.user) syncLists();
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    const client = createSupabaseBrowserClient();
    if (!client) {
      setError("Supabase environment variables are not configured in this deployment.");
      return;
    }

    try {
      if (mode === "login") {
        const { error: err } = await client.auth.signInWithPassword({ email, password });
        if (err) throw err;
        setMessage("Signed in successfully.");
      } else if (mode === "signup") {
        const { error: err } = await client.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName || email.split("@")[0] } },
        });
        if (err) throw err;
        setMessage("Account created. Check your inbox to verify your email address.");
      } else {
        const { error: err } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth`,
        });
        if (err) throw err;
        setMessage("Password recovery email dispatched.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication request failed.");
    }
  };

  const handleLogout = async () => {
    const client = createSupabaseBrowserClient();
    if (client) await client.auth.signOut();
    setUser(null);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 grid gap-8 lg:grid-cols-12 items-start">
      {/* Auth Panel */}
      <div className="lg:col-span-6 glass-panel rounded-2xl p-6 space-y-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-cyan-400">
            Identity & Sync
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white flex items-center gap-2">
            <User className="h-6 w-6 text-cyan-400" aria-hidden="true" />
            {user ? "Operator Profile" : mode === "login" ? "Sign In" : mode === "signup" ? "Create Account" : "Recover Password"}
          </h1>
        </div>

        {!configured && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-2">
            <p className="font-semibold flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Supabase Cloud Sync Setup (Optional)
            </p>
            <p className="text-amber-100/85 leading-relaxed">
              Add <code className="font-mono text-white">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono text-white">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (plus optional{" "}
              <code className="font-mono text-white">SUPABASE_SERVICE_ROLE_KEY</code>) to Vercel or{" "}
              <code className="font-mono text-white">.env.local</code>, then run{" "}
              <code className="font-mono text-white">supabase/schema.sql</code> in the Supabase SQL Editor to enable login and cross-device sync for watchlists, bookmarks, preferences, alert rules, and the visitor counter.
            </p>
            <Link
              href="/settings"
              className="inline-flex items-center rounded-md border border-amber-300/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] text-amber-100 hover:bg-amber-500/25"
            >
              Manage Local Preferences &amp; Alert Rules →
            </Link>
          </div>
        )}

        {user ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Authenticated Session Active
              </p>
              <p className="mt-1 font-mono text-xs text-emerald-200/90">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:border-rose-400/50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        ) : (
          <>
            <div className="flex rounded-xl border border-white/10 bg-[#050c1a] p-1 text-xs">
              {(["login", "signup", "reset"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError(null);
                    setMessage(null);
                  }}
                  className={`flex-1 rounded-lg py-2 font-medium capitalize transition ${
                    mode === m ? "bg-cyan-400/15 text-cyan-200 border border-cyan-400/35" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {m === "reset" ? "Reset" : m}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs text-slate-300 mb-1">Display Name</label>
                  <input
                    id="auth-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Analyst Name"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                  />
                </div>
              )}
              <div>
                <label htmlFor="auth-email" className="block text-xs text-slate-300 mb-1">Email Address</label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@domain.org"
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                />
              </div>
              {mode !== "reset" && (
                <div>
                  <label htmlFor="auth-password" className="block text-xs text-slate-300 mb-1">Password</label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400"
                  />
                </div>
              )}

              {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
              {message && <p role="status" className="text-xs text-emerald-300">{message}</p>}

              <button
                type="submit"
                className="w-full rounded-xl bg-cyan-400 py-2.5 text-xs font-bold uppercase tracking-wider text-[#020814] hover:bg-cyan-300 transition"
              >
                {mode === "login" ? "Sign In" : mode === "signup" ? "Create Account" : "Send Recovery Link"}
              </button>
            </form>
          </>
        )}
      </div>

      {/* Watchlist & Bookmarks */}
      <div className="lg:col-span-6 space-y-5">
        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            Saved Countries ({savedCountries.length})
          </h2>
          {savedCountries.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {savedCountries.map((code) => (
                <Link
                  key={code}
                  href={`/countries/${code}`}
                  className="rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 font-mono text-xs text-cyan-200 hover:bg-cyan-500/20"
                >
                  {code}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              No countries saved yet. Open any profile in <Link href="/countries" className="text-cyan-300 hover:underline">Country Explorer</Link> to save it.
            </p>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <CloudSun className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Saved Weather Cities ({weatherCities.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob(
                  [
                    JSON.stringify(
                      {
                        exportedAt: new Date().toISOString(),
                        savedCountries,
                        savedWeatherCities: weatherCities,
                        bookmarkedArticles: bookmarks,
                      },
                      null,
                      2
                    ),
                  ],
                  { type: "application/json" }
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "atlas-prime-watchlist.json";
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-400/45"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              Export JSON
            </button>
          </div>
          {weatherCities.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {weatherCities.map((city) => (
                <span
                  key={`${city.name}-${city.lat}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-100"
                >
                  <Link
                    href={`/weather?lat=${city.lat}&lng=${city.lng}&name=${encodeURIComponent(city.name)}&country=${encodeURIComponent(city.country ?? "")}`}
                    className="hover:underline"
                  >
                    {city.name}
                  </Link>
                  <button
                    type="button"
                    aria-label={`Remove ${city.name}`}
                    onClick={() => {
                      const next = weatherCities.filter(
                        (c) => !(c.name === city.name && Math.abs(c.lat - city.lat) < 0.01)
                      );
                      setWeatherCities(next);
                      try {
                        localStorage.setItem("atlas_weather_favorites_v1", JSON.stringify(next));
                      } catch {
                        // ignore storage error
                      }
                    }}
                    className="text-amber-200/70 hover:text-white"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Star any station in <Link href="/weather" className="text-cyan-300 hover:underline">Weather &amp; Live Radar</Link> to pin it here.
            </p>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            Bookmarked Articles ({bookmarks.length})
          </h2>
          {bookmarks.length > 0 ? (
            <ul className="space-y-2 text-xs">
              {bookmarks.map((url) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline break-all">
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-400">
              Bookmark articles from the <Link href="/news" className="text-cyan-300 hover:underline">Global News</Link> module to track them here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
