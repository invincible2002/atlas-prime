import { cn } from "@/lib/utilities/cn";

interface AtlasLogoProps {
  compact?: boolean;
  className?: string;
}

export function AtlasLogo({ compact = false, className }: AtlasLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="atlasRing" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop stopColor="#22d3ee" />
            <stop offset="1" stopColor="#2d7eff" />
          </linearGradient>
        </defs>
        <circle cx="18" cy="18" r="15.5" stroke="url(#atlasRing)" strokeWidth="1.4" strokeOpacity="0.6" />
        <ellipse cx="18" cy="18" rx="15.5" ry="6.2" transform="rotate(-24 18 18)" stroke="#22d3ee" strokeWidth="1.2" strokeOpacity="0.8" />
        <ellipse cx="18" cy="18" rx="6.5" ry="15.5" stroke="#2d7eff" strokeWidth="1" strokeOpacity="0.45" />
        <circle cx="18" cy="18" r="4.2" fill="#03060d" stroke="#22d3ee" strokeWidth="1.6" />
        <circle cx="18" cy="18" r="1.6" fill="#22d3ee" />
        <circle cx="30.6" cy="12.2" r="2.1" fill="#22d3ee" />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-bold tracking-[0.22em] text-white">
            ATLAS<span className="text-cyan-400"> PRIME</span>
          </span>
          <span className="mt-1 text-[9px] font-mono uppercase tracking-[0.26em] text-slate-400">
            Global Intelligence
          </span>
        </span>
      )}
    </span>
  );
}
