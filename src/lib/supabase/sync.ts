import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const SAVED_COUNTRIES_KEY = "atlas_saved_countries";
const BOOKMARKS_KEY = "atlas_bookmarks";

export interface SavedBookmarkItem {
  url: string;
  title?: string;
  source?: string;
  category?: string;
  publishedAt?: string;
}

function readLocalArray(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeLocalArray(key: string, values: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(new Set(values))));
  } catch {
    // ignore storage quota errors
  }
}

export function getLocalSavedCountries(): string[] {
  return readLocalArray(SAVED_COUNTRIES_KEY);
}

export function getLocalBookmarks(): string[] {
  return readLocalArray(BOOKMARKS_KEY);
}

export async function fetchSyncedCountries(): Promise<{ codes: string[]; synced: boolean }> {
  const local = getLocalSavedCountries();
  const client = createSupabaseBrowserClient();
  if (!client) return { codes: local, synced: false };

  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return { codes: local, synced: false };

    const { data, error } = await client
      .from("saved_countries")
      .select("country_code")
      .order("created_at", { ascending: false });
    if (error || !data) return { codes: local, synced: false };

    const remoteCodes = data.map((r) => String(r.country_code).toUpperCase());
    const merged = Array.from(new Set([...remoteCodes, ...local]));
    writeLocalArray(SAVED_COUNTRIES_KEY, merged);
    return { codes: merged, synced: true };
  } catch {
    return { codes: local, synced: false };
  }
}

export async function toggleSavedCountry(
  code: string,
  countryName: string,
  currentlySaved: boolean
): Promise<{ saved: boolean; synced: boolean }> {
  const normalized = code.toUpperCase();
  const local = getLocalSavedCountries();
  const nextLocal = currentlySaved
    ? local.filter((c) => c !== normalized)
    : Array.from(new Set([...local, normalized]));
  writeLocalArray(SAVED_COUNTRIES_KEY, nextLocal);

  const client = createSupabaseBrowserClient();
  if (!client) return { saved: !currentlySaved, synced: false };

  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return { saved: !currentlySaved, synced: false };

    if (currentlySaved) {
      const { error } = await client
        .from("saved_countries")
        .delete()
        .eq("user_id", authData.user.id)
        .eq("country_code", normalized);
      return { saved: !currentlySaved, synced: !error };
    }

    const { error } = await client.from("saved_countries").upsert(
      {
        user_id: authData.user.id,
        country_code: normalized,
        country_name: countryName.slice(0, 120),
      },
      { onConflict: "user_id,country_code" }
    );
    return { saved: !currentlySaved, synced: !error };
  } catch {
    return { saved: !currentlySaved, synced: false };
  }
}

export async function fetchSyncedBookmarks(): Promise<{ urls: string[]; synced: boolean }> {
  const local = getLocalBookmarks();
  const client = createSupabaseBrowserClient();
  if (!client) return { urls: local, synced: false };

  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return { urls: local, synced: false };

    const { data, error } = await client
      .from("bookmarked_articles")
      .select("article_url")
      .order("created_at", { ascending: false });
    if (error || !data) return { urls: local, synced: false };

    const remoteUrls = data.map((r) => String(r.article_url));
    const merged = Array.from(new Set([...remoteUrls, ...local]));
    writeLocalArray(BOOKMARKS_KEY, merged);
    return { urls: merged, synced: true };
  } catch {
    return { urls: local, synced: false };
  }
}

export async function toggleBookmarkArticle(
  item: SavedBookmarkItem,
  currentlyBookmarked: boolean
): Promise<{ bookmarked: boolean; urls: string[]; synced: boolean }> {
  const local = getLocalBookmarks();
  const nextLocal = currentlyBookmarked
    ? local.filter((u) => u !== item.url)
    : Array.from(new Set([...local, item.url]));
  writeLocalArray(BOOKMARKS_KEY, nextLocal);

  const client = createSupabaseBrowserClient();
  if (!client) return { bookmarked: !currentlyBookmarked, urls: nextLocal, synced: false };

  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return { bookmarked: !currentlyBookmarked, urls: nextLocal, synced: false };

    if (currentlyBookmarked) {
      const { error } = await client
        .from("bookmarked_articles")
        .delete()
        .eq("user_id", authData.user.id)
        .eq("article_url", item.url);
      return { bookmarked: !currentlyBookmarked, urls: nextLocal, synced: !error };
    }

    const { error } = await client.from("bookmarked_articles").upsert(
      {
        user_id: authData.user.id,
        article_url: item.url.slice(0, 1000),
        title: (item.title ?? item.url).slice(0, 300),
        source: (item.source ?? "External Feed").slice(0, 120),
        category: item.category ?? "World",
        published_at: item.publishedAt ?? null,
      },
      { onConflict: "user_id,article_url" }
    );
    return { bookmarked: !currentlyBookmarked, urls: nextLocal, synced: !error };
  } catch {
    return { bookmarked: !currentlyBookmarked, urls: nextLocal, synced: false };
  }
}

export async function fetchSyncedPreferences(): Promise<{
  prefs: import("@/lib/preferences").UserPreferences | null;
  synced: boolean;
}> {
  const client = createSupabaseBrowserClient();
  if (!client) return { prefs: null, synced: false };
  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return { prefs: null, synced: false };
    const { data, error } = await client
      .from("profiles")
      .select("preferences_json")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (error || !data?.preferences_json) return { prefs: null, synced: false };
    const { sanitizePreferences } = await import("@/lib/preferences");
    return { prefs: sanitizePreferences(data.preferences_json), synced: true };
  } catch {
    return { prefs: null, synced: false };
  }
}

export async function pushSyncedPreferences(
  prefs: import("@/lib/preferences").UserPreferences
): Promise<boolean> {
  const client = createSupabaseBrowserClient();
  if (!client) return false;
  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return false;
    const { error } = await client.from("profiles").upsert(
      {
        id: authData.user.id,
        preferences_json: prefs,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return !error;
  } catch {
    return false;
  }
}

export interface SyncedWeatherCity {
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export async function fetchSyncedWeatherCities(): Promise<{
  cities: SyncedWeatherCity[];
  synced: boolean;
}> {
  const client = createSupabaseBrowserClient();
  if (!client) return { cities: [], synced: false };
  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return { cities: [], synced: false };
    const { data, error } = await client
      .from("saved_weather_cities")
      .select("name,country,lat,lng")
      .order("created_at", { ascending: false });
    if (error || !data) return { cities: [], synced: false };
    return {
      cities: data.map((r) => ({
        name: String(r.name),
        country: String(r.country ?? ""),
        lat: Number(r.lat),
        lng: Number(r.lng),
      })),
      synced: true,
    };
  } catch {
    return { cities: [], synced: false };
  }
}

export async function upsertSyncedWeatherCity(city: SyncedWeatherCity): Promise<boolean> {
  const client = createSupabaseBrowserClient();
  if (!client) return false;
  try {
    const { data: authData } = await client.auth.getUser();
    if (!authData.user) return false;
    const { error } = await client.from("saved_weather_cities").upsert(
      {
        user_id: authData.user.id,
        name: city.name.slice(0, 100),
        country: city.country.slice(0, 100),
        lat: city.lat,
        lng: city.lng,
      },
      { onConflict: "user_id,name" }
    );
    return !error;
  } catch {
    return false;
  }
}

