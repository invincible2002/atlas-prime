export type TempUnitPref = "C" | "F";
export type MapStylePref = "atlas" | "satellite";
export type RefreshIntervalPref = 20 | 60 | 0; // 0 = manual only

export interface HomeCityPref {
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export interface AlertRules {
  enabled: boolean;
  browserNotifications: boolean;
  minQuakeMag: number;
  maxAqiThreshold: number;
  minKpStorm: number;
  gdacsRedOnly: boolean;
  watchRegions: string[]; // e.g. ["Global", "India", "Andhra Pradesh"]
  customKeywords: string[];
}

export interface UserPreferences {
  tempUnit: TempUnitPref;
  defaultMapStyle: MapStylePref;
  refreshIntervalSec: RefreshIntervalPref;
  homeCity: HomeCityPref;
  alertRules: AlertRules;
}

export const PREFERENCES_STORAGE_KEY = "atlas_prime_preferences_v1";

export const DEFAULT_HOME_CITY: HomeCityPref = {
  name: "New Delhi",
  country: "India",
  lat: 28.6139,
  lng: 77.209,
};

export const DEFAULT_ALERT_RULES: AlertRules = {
  enabled: true,
  browserNotifications: false,
  minQuakeMag: 4.5,
  maxAqiThreshold: 150,
  minKpStorm: 5,
  gdacsRedOnly: false,
  watchRegions: ["Global", "India"],
  customKeywords: [],
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  tempUnit: "C",
  defaultMapStyle: "atlas",
  refreshIntervalSec: 20,
  homeCity: DEFAULT_HOME_CITY,
  alertRules: DEFAULT_ALERT_RULES,
};

export function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== "object") return DEFAULT_PREFERENCES;
  const obj = raw as Partial<UserPreferences>;
  const rules = (obj.alertRules ?? {}) as Partial<AlertRules>;
  const home = (obj.homeCity ?? {}) as Partial<HomeCityPref>;

  const tempUnit: TempUnitPref = obj.tempUnit === "F" ? "F" : "C";
  const defaultMapStyle: MapStylePref =
    obj.defaultMapStyle === "satellite" ? "satellite" : "atlas";
  const refreshIntervalSec: RefreshIntervalPref =
    obj.refreshIntervalSec === 60 || obj.refreshIntervalSec === 0 ? obj.refreshIntervalSec : 20;

  const homeCity: HomeCityPref =
    typeof home.name === "string" &&
    home.name.trim() &&
    typeof home.lat === "number" &&
    Number.isFinite(home.lat) &&
    typeof home.lng === "number" &&
    Number.isFinite(home.lng)
      ? {
          name: home.name.slice(0, 80),
          country: typeof home.country === "string" ? home.country.slice(0, 80) : "",
          lat: home.lat,
          lng: home.lng,
        }
      : DEFAULT_HOME_CITY;

  const watchRegions = Array.isArray(rules.watchRegions)
    ? rules.watchRegions
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((s) => s.trim().slice(0, 50))
        .slice(0, 12)
    : DEFAULT_ALERT_RULES.watchRegions;

  const customKeywords = Array.isArray(rules.customKeywords)
    ? rules.customKeywords
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((s) => s.trim().slice(0, 40))
        .slice(0, 15)
    : [];

  return {
    tempUnit,
    defaultMapStyle,
    refreshIntervalSec,
    homeCity,
    alertRules: {
      enabled: typeof rules.enabled === "boolean" ? rules.enabled : true,
      browserNotifications:
        typeof rules.browserNotifications === "boolean" ? rules.browserNotifications : false,
      minQuakeMag:
        typeof rules.minQuakeMag === "number" && rules.minQuakeMag >= 2.5 && rules.minQuakeMag <= 8
          ? rules.minQuakeMag
          : DEFAULT_ALERT_RULES.minQuakeMag,
      maxAqiThreshold:
        typeof rules.maxAqiThreshold === "number" &&
        rules.maxAqiThreshold >= 50 &&
        rules.maxAqiThreshold <= 400
          ? rules.maxAqiThreshold
          : DEFAULT_ALERT_RULES.maxAqiThreshold,
      minKpStorm:
        typeof rules.minKpStorm === "number" && rules.minKpStorm >= 3 && rules.minKpStorm <= 9
          ? rules.minKpStorm
          : DEFAULT_ALERT_RULES.minKpStorm,
      gdacsRedOnly: typeof rules.gdacsRedOnly === "boolean" ? rules.gdacsRedOnly : false,
      watchRegions,
      customKeywords,
    },
  };
}

export function loadLocalPreferences(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function saveLocalPreferences(prefs: UserPreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

export interface EvaluableAlert {
  id: string;
  domain: string;
  severity: "critical" | "warning" | "advisory";
  title: string;
  detail: string;
  metricLabel?: string;
}

/**
 * Evaluates whether a verified alert matches the user's custom watch rules.
 */
export function matchesAlertRules(alert: EvaluableAlert, rules: AlertRules): boolean {
  if (!rules.enabled) return false;
  const hay = `${alert.title} ${alert.detail} ${alert.metricLabel ?? ""}`.toLowerCase();

  if (rules.customKeywords.length > 0) {
    if (rules.customKeywords.some((kw) => hay.includes(kw.toLowerCase()))) {
      return true;
    }
  }

  const watchesGlobal =
    rules.watchRegions.length === 0 ||
    rules.watchRegions.some((r) => r.toLowerCase() === "global");
  const matchesRegion =
    watchesGlobal || rules.watchRegions.some((r) => hay.includes(r.toLowerCase()));

  if (!matchesRegion) return false;

  if (alert.domain === "seismic") {
    const m = alert.metricLabel?.match(/M\s*(\d+(?:\.\d+)?)/i);
    if (m) return Number(m[1]) >= rules.minQuakeMag;
    return alert.severity === "critical";
  }

  if (alert.domain === "air-quality") {
    const m = alert.metricLabel?.match(/AQI\s*(\d+)/i);
    if (m) return Number(m[1]) >= rules.maxAqiThreshold;
    return false;
  }

  if (alert.domain === "space") {
    const m = alert.metricLabel?.match(/Kp\s*(\d+(?:\.\d+)?)/i);
    if (m) return Number(m[1]) >= rules.minKpStorm;
    return alert.severity === "critical";
  }

  if (alert.domain === "disaster") {
    if (rules.gdacsRedOnly) return alert.severity === "critical";
    return alert.severity === "critical" || alert.severity === "warning";
  }

  return alert.severity === "critical";
}
