import Link from "next/link";
import { AtlasLogo } from "@/components/ui/AtlasLogo";
import { VisitorCounter } from "@/components/layout/VisitorCounter";

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.08] bg-[#02050a]">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <AtlasLogo />
            <p className="text-sm text-slate-400 leading-relaxed max-w-xs">
              Discover. Analyze. Understand. Public-source global intelligence, Earth observation, and analytical tools.
            </p>
            <p className="text-[11px] font-mono text-slate-500">
              All orbital, environmental, and news telemetry comes from open public datasets — no classified data is accessed or implied.
            </p>
          </div>

          <div>
            <h2 className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-400 mb-3">
              Platform
            </h2>
            <ul className="space-y-2 text-sm text-slate-400">
              <li><Link href="/dashboard" className="hover:text-white transition">Intelligence Center</Link></li>
              <li><Link href="/globe" className="hover:text-white transition">3D Earth Explorer</Link></li>
              <li><Link href="/countries" className="hover:text-white transition">Country Intelligence</Link></li>
              <li><Link href="/analytics" className="hover:text-white transition">Analytics Center</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-400 mb-3">
              Live Systems
            </h2>
            <ul className="space-y-2 text-sm text-slate-400">
              <li><Link href="/news" className="hover:text-white transition">Global News &amp; Events</Link></li>
              <li><Link href="/news?tab=seismic" className="hover:text-white transition">Seismic Activity (USGS)</Link></li>
              <li><Link href="/weather" className="hover:text-white transition">Weather &amp; Live Radar</Link></li>
              <li><Link href="/compare" className="hover:text-white transition">Compare Locations</Link></li>
              <li><Link href="/satellites" className="hover:text-white transition">Satellites &amp; Space</Link></li>
              <li><Link href="/assistant" className="hover:text-white transition">AI Intelligence Assistant</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-400 mb-3">
              Verified Sources
            </h2>
            <ul className="space-y-2 text-xs text-slate-400 font-mono">
              <li>World Bank API v2 &amp; Profiles</li>
              <li>Open-Meteo Weather, AQ &amp; Grid</li>
              <li>RainViewer Radar · NASA GIBS</li>
              <li>USGS Seismic · NASA EONET v3</li>
              <li>NOAA SWPC · WhereTheISS</li>
              <li>CelesTrak · Launch Library 2</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-xs text-slate-500">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4">
            <p>© {new Date().getFullYear()} ATLAS PRIME Global Intelligence Network.</p>
            <VisitorCounter />
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/settings" className="hover:text-slate-300 transition">Settings &amp; Alert Rules</Link>
            <Link href="/about" className="hover:text-slate-300 transition">Methodology &amp; Data Sources</Link>
            <Link href="/auth" className="hover:text-slate-300 transition">Account</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
