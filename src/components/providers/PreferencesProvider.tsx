"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_PREFERENCES,
  loadLocalPreferences,
  saveLocalPreferences,
  type AlertRules,
  type UserPreferences,
} from "@/lib/preferences";
import { fetchSyncedPreferences, pushSyncedPreferences } from "@/lib/supabase/sync";

interface PreferencesContextValue {
  prefs: UserPreferences;
  hydrated: boolean;
  cloudSynced: boolean;
  updatePrefs: (patch: Partial<UserPreferences>) => void;
  updateAlertRules: (patch: Partial<AlertRules>) => void;
  resetPrefs: () => void;
  refreshIntervalMs: number | false;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  prefs: DEFAULT_PREFERENCES,
  hydrated: false,
  cloudSynced: false,
  updatePrefs: () => {},
  updateAlertRules: () => {},
  resetPrefs: () => {},
  refreshIntervalMs: 20_000,
});

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [hydrated, setHydrated] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);

  useEffect(() => {
    let active = true;
    const init = setTimeout(() => {
      if (!active) return;
      const local = loadLocalPreferences();
      setPrefs(local);
      setHydrated(true);
    }, 0);

    fetchSyncedPreferences().then((res) => {
      if (!active) return;
      if (res.synced && res.prefs) {
        setPrefs(res.prefs);
        saveLocalPreferences(res.prefs);
        setCloudSynced(true);
      }
    });

    return () => {
      active = false;
      clearTimeout(init);
    };
  }, []);

  const persist = useCallback((next: UserPreferences) => {
    saveLocalPreferences(next);
    void pushSyncedPreferences(next).then((ok) => {
      if (ok) setCloudSynced(true);
    });
  }, []);

  const updatePrefs = useCallback(
    (patch: Partial<UserPreferences>) => {
      setPrefs((prev) => {
        const next: UserPreferences = {
          ...prev,
          ...patch,
          alertRules: patch.alertRules
            ? { ...prev.alertRules, ...patch.alertRules }
            : prev.alertRules,
        };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const updateAlertRules = useCallback(
    (patch: Partial<AlertRules>) => {
      setPrefs((prev) => {
        const next: UserPreferences = {
          ...prev,
          alertRules: { ...prev.alertRules, ...patch },
        };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_PREFERENCES);
    persist(DEFAULT_PREFERENCES);
  }, [persist]);

  const refreshIntervalMs = useMemo<number | false>(
    () => (prefs.refreshIntervalSec === 0 ? false : prefs.refreshIntervalSec * 1000),
    [prefs.refreshIntervalSec]
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      prefs,
      hydrated,
      cloudSynced,
      updatePrefs,
      updateAlertRules,
      resetPrefs,
      refreshIntervalMs,
    }),
    [prefs, hydrated, cloudSynced, updatePrefs, updateAlertRules, resetPrefs, refreshIntervalMs]
  );

  return (
    <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  return useContext(PreferencesContext);
}
