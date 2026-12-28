"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Bell,
  BellRing,
  Check,
  Cloud,
  Globe2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Satellite,
  Settings,
  ShieldCheck,
  Sliders,
  Thermometer,
} from "lucide-react";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { LocationSearchBox } from "@/components/search/LocationSearchBox";
import { cn } from "@/lib/utilities/cn";
import type { LocationResult } from "@/types";
import type { RefreshIntervalPref } from "@/lib/preferences";

const PRESET_REGIONS = [
  "Global",
  "India",
  "Andhra Pradesh",
  "United States",
  "Japan",
  "Europe",
  "Pacific",
  "Indonesia",
];

const HOME_PRESETS = [
  { name: "New Delhi", country: "India", lat: 28.6139, lng: 77.209 },
  { name: "Vijayawada", country: "India", lat: 16.5192, lng: 80.6238 },
  { name: "London", country: "United Kingdom", lat: 51.5074, lng: -0.1278 },
  { name: "New York", country: "United States", lat: 40.7128, lng: -74.006 },
  { name: "Tokyo", country: "Japan", lat: 35.6762, lng: 139.6503 },
  { name: "Sydney", country: "Australia", lat: -33.8688, lng: 151.2093 },
];

export default function SettingsPage() {
  const { prefs, cloudSynced, updatePrefs, updateAlertRules, resetPrefs } = usePreferences();
  const [keywordDraft, setKeywordDraft] = useState("");
  const [regionDraft, setRegionDraft] = useState("");
  const [notifStatus, setNotifStatus] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const flashSaved = () => {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const toggleRegion = (reg: string) => {
    const cur = prefs.alertRules.watchRegions;
    const next = cur.includes(reg) ? cur.filter((r) => r !== reg) : [...cur, reg];
    updateAlertRules({ watchRegions: next });
    flashSaved();
  };

  const addRegion = () => {
    const clean = regionDraft.trim();
    if (!clean) return;
    if (!prefs.alertRules.watchRegions.includes(clean)) {
      updateAlertRules({ watchRegions: [...prefs.alertRules.watchRegions, clean].slice(0, 12) });
      flashSaved();
    }
    setRegionDraft("");
  };

  const addKeyword = () => {
    const clean = keywordDraft.trim();
    if (!clean) return;
    if (!prefs.alertRules.customKeywords.includes(clean)) {
      updateAlertRules({
        customKeywords: [...prefs.alertRules.customKeywords, clean].slice(0, 15),
      });
      flashSaved();
    }
    setKeywordDraft("");
  };

  const removeKeyword = (kw: string) => {
    updateAlertRules({
      customKeywords: prefs.alertRules.customKeywords.filter((k) => k !== kw),
    });
    flashSaved();
  };

  const handleToggleBrowserNotifications = async () => {
    if (prefs.alertRules.browserNotifications) {
      updateAlertRules({ browserNotifications: false });
      setNotifStatus("Browser notifications disabled.");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifStatus("This browser does not support desktop notifications.");
      return;
    }
    if (Notification.permission === "granted") {
      updateAlertRules({ browserNotifications: true });
      setNotifStatus("Browser notifications enabled.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      updateAlertRules({ browserNotifications: true });
      setNotifStatus("Permission granted — matching alerts will trigger notifications.");
    } else {
      updateAlertRules({ browserNotifications: false });
      setNotifStatus("Notification permission denied by browser. In-app toasts still work.");
    }
  };

  const sendTestNotification = () => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      new Notification("ATLAS PRIME Alert Rule Test", {
        body: `Monitoring ${prefs.alertRules.watchRegions.join(", ") || "Global"} · M${prefs.alertRules.minQuakeMag}+ · AQI ≥ ${prefs.alertRules.maxAqiThreshold} · Kp ≥ ${prefs.alertRules.minKpStorm}`,
      });
      setNotifStatus("Test desktop notification dispatched.");
    } else {
      setNotifStatus("Enable Browser Notifications first to test desktop alerts.");
    }
  };

  const handleSelectHomeCity = (loc: LocationResult) => {
    updatePrefs({
      homeCity: {
        name: loc.name,
        country: loc.country || loc.state || "",
        lat: loc.lat,
        lng: loc.lng,
      },
    });
    flashSaved();
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-cyan-400">
            Personalization &amp; Alert Engine
          </p>
          <h1 className="mt-1 text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Settings className="h-7 w-7 text-cyan-400" aria-hidden="true" />
            Preferences &amp; Alert Rules
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure global defaults, home location, auto-refresh speed, and custom real-time watch rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px]",
              cloudSynced
                ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                : "border-white/15 bg-white/[0.04] text-slate-300"
            )}
          >
            <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            {cloudSynced ? "Cloud Synced" : "Saved Locally"}
          </span>
          {savedToast && (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-[11px] text-cyan-200">
              <Check className="h-3 w-3" aria-hidden="true" />
              Saved
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              resetPrefs();
              flashSaved();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Global Defaults */}
      <section className="relative z-30 glass-panel rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Global Platform Defaults</h2>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {/* Temperature unit */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Thermometer className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
              Default Temperature Unit
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#040914] p-1 font-mono text-xs">
              {(["C", "F"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    updatePrefs({ tempUnit: u });
                    flashSaved();
                  }}
                  aria-pressed={prefs.tempUnit === u}
                  className={cn(
                    "rounded-lg py-2 transition",
                    prefs.tempUnit === u
                      ? "bg-cyan-400/20 text-cyan-100 font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  °{u} ({u === "C" ? "Celsius" : "Fahrenheit"})
                </button>
              ))}
            </div>
          </div>

          {/* Default Map Basemap */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Satellite className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
              Default Map &amp; Globe Style
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#040914] p-1 font-mono text-xs">
              {(["atlas", "satellite"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    updatePrefs({ defaultMapStyle: s });
                    flashSaved();
                  }}
                  aria-pressed={prefs.defaultMapStyle === s}
                  className={cn(
                    "inline-flex items-center justify-center gap-1 rounded-lg py-2 capitalize transition",
                    prefs.defaultMapStyle === s
                      ? s === "satellite"
                        ? "bg-blue-500/30 text-blue-100 font-semibold"
                        : "bg-cyan-400/20 text-cyan-100 font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  {s === "atlas" ? (
                    <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Satellite className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Auto-Refresh Interval */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <RefreshCw className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              Live Auto-Refresh Cadence
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#040914] p-1 font-mono text-xs">
              {([
                { v: 20, label: "20s" },
                { v: 60, label: "60s" },
                { v: 0, label: "Off" },
              ] as Array<{ v: RefreshIntervalPref; label: string }>).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => {
                    updatePrefs({ refreshIntervalSec: opt.v });
                    flashSaved();
                  }}
                  aria-pressed={prefs.refreshIntervalSec === opt.v}
                  className={cn(
                    "rounded-lg py-2 transition",
                    prefs.refreshIntervalSec === opt.v
                      ? "bg-emerald-500/20 text-emerald-200 font-semibold"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Default Home City */}
        <div className="border-t border-white/[0.08] pt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <MapPin className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Default Home City (used in Weather Hub &amp; ISS Pass Estimates)
            </span>
            <span className="font-mono text-[11px] text-cyan-300">
              Active: {prefs.homeCity.name}
              {prefs.homeCity.country ? `, ${prefs.homeCity.country}` : ""} ({prefs.homeCity.lat.toFixed(2)}°, {prefs.homeCity.lng.toFixed(2)}°)
            </span>
          </div>
          <LocationSearchBox
            compact
            showExamples={false}
            placeholder="Search your city, village, or PIN code as default home location…"
            onSelect={handleSelectHomeCity}
          />
          <div className="flex flex-wrap gap-1.5">
            {HOME_PRESETS.map((city) => (
              <button
                key={city.name}
                type="button"
                onClick={() => {
                  updatePrefs({ homeCity: city });
                  flashSaved();
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs transition",
                  prefs.homeCity.name === city.name
                    ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                )}
              >
                {city.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Personal Alert Watch Rules */}
      <section className="glass-panel rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">Personal Alert Rules &amp; Notifications</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                updateAlertRules({ enabled: !prefs.alertRules.enabled });
                flashSaved();
              }}
              aria-pressed={prefs.alertRules.enabled}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-mono transition",
                prefs.alertRules.enabled
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                  : "border-white/15 bg-white/[0.04] text-slate-400"
              )}
            >
              {prefs.alertRules.enabled ? "Rules ACTIVE" : "Rules PAUSED"}
            </button>

            <button
              type="button"
              onClick={handleToggleBrowserNotifications}
              aria-pressed={prefs.alertRules.browserNotifications}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                prefs.alertRules.browserNotifications
                  ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                  : "border-white/15 bg-white/[0.04] text-slate-300 hover:border-cyan-400/40"
              )}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              {prefs.alertRules.browserNotifications
                ? "Browser Alerts ON"
                : "Enable Browser Alerts"}
            </button>

            <button
              type="button"
              onClick={sendTestNotification}
              className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              Test Alert
            </button>
          </div>
        </div>

        {notifStatus && (
          <p role="status" className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
            {notifStatus}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1.5 text-xs">
            <span className="text-slate-400 block">Min Earthquake Magnitude</span>
            <select
              value={prefs.alertRules.minQuakeMag}
              onChange={(e) => {
                updateAlertRules({ minQuakeMag: Number(e.target.value) });
                flashSaved();
              }}
              className="w-full rounded-lg border border-white/15 bg-[#040914] px-3 py-2 font-mono text-white"
            >
              <option value={3.0}>M 3.0+</option>
              <option value={4.0}>M 4.0+</option>
              <option value={4.5}>M 4.5+</option>
              <option value={5.5}>M 5.5+</option>
              <option value={6.0}>M 6.0+</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-slate-400 block">Air Quality Alert (US AQI)</span>
            <select
              value={prefs.alertRules.maxAqiThreshold}
              onChange={(e) => {
                updateAlertRules({ maxAqiThreshold: Number(e.target.value) });
                flashSaved();
              }}
              className="w-full rounded-lg border border-white/15 bg-[#040914] px-3 py-2 font-mono text-white"
            >
              <option value={100}>AQI ≥ 100</option>
              <option value={150}>AQI ≥ 150</option>
              <option value={200}>AQI ≥ 200</option>
              <option value={300}>AQI ≥ 300</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-slate-400 block">Geomagnetic Storm (Kp)</span>
            <select
              value={prefs.alertRules.minKpStorm}
              onChange={(e) => {
                updateAlertRules({ minKpStorm: Number(e.target.value) });
                flashSaved();
              }}
              className="w-full rounded-lg border border-white/15 bg-[#040914] px-3 py-2 font-mono text-white"
            >
              <option value={4}>Kp ≥ 4 (Active)</option>
              <option value={5}>Kp ≥ 5 (G1 Storm)</option>
              <option value={6}>Kp ≥ 6 (G2 Storm)</option>
              <option value={7}>Kp ≥ 7 (G3 Strong)</option>
            </select>
          </label>

          <div className="space-y-1.5 text-xs">
            <span className="text-slate-400 block">GDACS Disaster Filter</span>
            <button
              type="button"
              onClick={() => {
                updateAlertRules({ gdacsRedOnly: !prefs.alertRules.gdacsRedOnly });
                flashSaved();
              }}
              aria-pressed={prefs.alertRules.gdacsRedOnly}
              className={cn(
                "w-full rounded-lg border px-3 py-2 font-mono text-left transition",
                prefs.alertRules.gdacsRedOnly
                  ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                  : "border-white/15 bg-[#040914] text-slate-300"
              )}
            >
              {prefs.alertRules.gdacsRedOnly ? "Red Alerts Only" : "Red & Orange Alerts"}
            </button>
          </div>
        </div>

        {/* Watched Regions */}
        <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
          <p className="text-xs font-medium text-slate-300">Watched Regions</p>
          <div className="flex flex-wrap gap-1.5">
            {Array.from(new Set([...PRESET_REGIONS, ...prefs.alertRules.watchRegions])).map(
              (reg) => {
                const active = prefs.alertRules.watchRegions.includes(reg);
                return (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => toggleRegion(reg)}
                    aria-pressed={active}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition",
                      active
                        ? "border-cyan-400/55 bg-cyan-400/15 text-cyan-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                    )}
                  >
                    {reg}
                  </button>
                );
              }
            )}
          </div>
          <div className="flex gap-2 max-w-md">
            <input
              type="text"
              value={regionDraft}
              onChange={(e) => setRegionDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addRegion();
                }
              }}
              placeholder="Add custom region (e.g. Bay of Bengal, Japan)…"
              className="flex-1 rounded-lg border border-white/15 bg-[#040914] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={addRegion}
              className="rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
            >
              Add
            </button>
          </div>
        </div>

        {/* Custom Keywords */}
        <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
          <p className="text-xs font-medium text-slate-300">
            Custom Trigger Keywords (matches any alert regardless of region)
          </p>
          <div className="flex gap-2 max-w-md">
            <input
              type="text"
              value={keywordDraft}
              onChange={(e) => setKeywordDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addKeyword();
                }
              }}
              placeholder="e.g. cyclone, tsunami, ISRO, volcano…"
              className="flex-1 rounded-lg border border-white/15 bg-[#040914] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={addKeyword}
              className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
            >
              Add
            </button>
          </div>
          {prefs.alertRules.customKeywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {prefs.alertRules.customKeywords.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => removeKeyword(kw)}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] text-amber-200 hover:bg-rose-500/20 hover:text-rose-200"
                  title="Click to remove keyword"
                >
                  {kw} ×
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Cloud Sync Link */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-slate-300">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Preferences and alert rules save instantly in your browser and automatically sync across devices once you sign in with Supabase Auth.
          </p>
        </div>
        <Link
          href="/auth"
          className="rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
        >
          Account &amp; Sync Setup →
        </Link>
      </div>
    </div>
  );
}
