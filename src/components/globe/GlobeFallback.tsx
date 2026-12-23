"use client";

import type { GlobeHub } from "@/types";
import { formatCoords } from "@/lib/utilities/format";
import { cn } from "@/lib/utilities/cn";

interface GlobeFallbackProps {
  hubs: GlobeHub[];
  selectedHub?: GlobeHub | null;
  onSelectHub?: (hub: GlobeHub) => void;
  className?: string;
}

export function GlobeFallback({ hubs, selectedHub, onSelectHub, className }: GlobeFallbackProps) {
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden rounded-2xl bg-[#03060d]",
        className
      )}
    >
      <div
        className="relative h-[320px] w-[320px] sm:h-[420px] sm:w-[420px] rounded-full border border-cyan-400/35"
        style={{
          background:
            "radial-gradient(circle at 35% 30%, rgba(45,126,255,0.32), rgba(8,22,50,0.92) 55%, #02050c 100%)",
          boxShadow: "0 0 80px -10px rgba(34,211,238,0.35), inset -28px -18px 60px rgba(0,0,0,0.85)",
        }}
      >
        <svg viewBox="0 0 400 400" className="h-full w-full opacity-55" aria-hidden="true">
          <circle cx="200" cy="200" r="198" fill="none" stroke="#22d3ee" strokeWidth="0.8" strokeOpacity="0.4" />
          {[65, 115, 160].map((rx) => (
            <ellipse
              key={rx}
              cx="200"
              cy="200"
              rx={rx}
              ry="198"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="0.6"
              strokeOpacity="0.28"
            />
          ))}
          {[80, 140, 200, 260, 320].map((y) => (
            <line
              key={y}
              x1="12"
              y1={y}
              x2="388"
              y2={y}
              stroke="#2d7eff"
              strokeWidth="0.6"
              strokeOpacity="0.28"
            />
          ))}
        </svg>

        {hubs.slice(0, 8).map((hub) => {
          const x = ((hub.lng + 180) / 360) * 80 + 10;
          const y = ((90 - hub.lat) / 180) * 76 + 12;
          const active = selectedHub?.id === hub.id;
          return (
            <button
              key={hub.id}
              type="button"
              onClick={() => onSelectHub?.(hub)}
              title={`${hub.name} (${formatCoords(hub.lat, hub.lng)})`}
              style={{ left: `${x}%`, top: `${y}%` }}
              className={cn(
                "absolute -translate-x-1/2 -translate-y-1/2 h-3 w-3 rounded-full transition-transform",
                active
                  ? "bg-cyan-300 ring-4 ring-cyan-400/40 scale-125"
                  : "bg-sky-400/80 hover:bg-cyan-300 hover:scale-125"
              )}
              aria-label={`Select ${hub.name}, ${hub.country}`}
            />
          );
        })}
      </div>
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-black/60 px-3 py-1 text-[10px] font-mono uppercase tracking-[0.16em] text-slate-300 whitespace-nowrap">
        2D Tactical Fallback · WebGL Unavailable
      </div>
    </div>
  );
}
