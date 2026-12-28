"use client";

import { useEffect, useState } from "react";

export function useAutoRefreshCountdown(
  dataUpdatedAt: number,
  intervalMs: number,
  isFetching: boolean
) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const init = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
    };
  }, []);

  if (nowMs === null || dataUpdatedAt <= 0) {
    return {
      countdownLabel: isFetching ? "Syncing…" : "Auto 20s",
      lastUpdatedLabel: null as string | null,
    };
  }

  const remainingMs = Math.max(0, intervalMs - (nowMs - dataUpdatedAt));
  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, "0");

  const updatedDate = new Date(dataUpdatedAt);
  const lastUpdatedLabel = updatedDate.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  return {
    countdownLabel: isFetching ? "Syncing…" : `${mins}:${secs}`,
    lastUpdatedLabel,
  };
}
