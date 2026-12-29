"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "atlas_pwa_install_dismissed";

export function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Register lightweight Service Worker in production builds for offline shell resilience
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // fail quietly on unsupported contexts
      });
    }

    try {
      if (sessionStorage.getItem(DISMISS_KEY) === "1") {
        setTimeout(() => setDismissed(true), 0);
      }
    } catch {
      // ignore storage errors
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!deferredPrompt || dismissed) return null;

  const handleInstall = async () => {
    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } finally {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="status"
      className="fixed bottom-3 left-3 right-3 sm:right-auto sm:bottom-4 sm:left-4 z-40 flex items-center justify-between sm:justify-start gap-2.5 rounded-xl border border-cyan-400/40 bg-[#050c1a]/95 px-3.5 py-2.5 text-xs text-slate-100 shadow-2xl backdrop-blur-xl"
    >
      <Download className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden="true" />
      <span className="font-medium">Install ATLAS PRIME</span>
      <button
        type="button"
        onClick={handleInstall}
        className="rounded-lg bg-cyan-400 px-2.5 py-1 font-semibold text-[#020814] hover:bg-cyan-300 transition"
      >
        Install
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install prompt"
        className="rounded p-1 text-slate-400 hover:text-white"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
