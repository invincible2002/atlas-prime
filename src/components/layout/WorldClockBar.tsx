"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

const ZONES = [
  { id: "UTC", label: "UTC", tz: "UTC" },
  { id: "IST", label: "India (IST)", tz: "Asia/Kolkata" },
  { id: "LON", label: "London", tz: "Europe/London" },
  { id: "NYC", label: "New York", tz: "America/New_York" },
  { id: "TYO", label: "Tokyo", tz: "Asia/Tokyo" },
];

function formatZoneTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function WorldClockBar() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const init = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(init);
      clearInterval(id);
    };
  }, []);

  return (
    <div
      className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      role="region"
      aria-label="Global synchronized world clocks"
    >
      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-400">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Global Time
      </span>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono tabular-nums">
        {ZONES.map((z) => (
          <div key={z.id} className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">{z.label}</span>
            <span className="text-white font-semibold">
              {now ? formatZoneTime(now, z.tz) : "--:--:--"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
