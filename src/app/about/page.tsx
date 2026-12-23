import { ShieldCheck, Globe2, Database, Cpu } from "lucide-react";
import { DATA_SOURCES } from "@/constants/globe";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div className="space-y-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-cyan-400">
          Architecture & Integrity
        </p>
        <h1 className="text-4xl font-bold text-white tracking-tight">
          About ATLAS PRIME
        </h1>
        <p className="text-base text-slate-300 leading-relaxed max-w-3xl">
          ATLAS PRIME (Discover. Analyze. Understand.) is a next-generation global intelligence and analytics web platform combining interactive 3D Earth visualization with open, verifiable public datasets.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <div className="glass-panel rounded-2xl p-5 space-y-2">
          <Globe2 className="h-5 w-5 text-cyan-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Accurate Geometry</h2>
          <p className="text-xs leading-relaxed text-slate-400">
            Both our 3D WebGL Earth textures and MapLibre GL JS layers are generated from open Natural Earth / world-atlas geographic datasets — zero broken CDN dependencies.
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5 space-y-2">
          <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Zero Fabrication</h2>
          <p className="text-xs leading-relaxed text-slate-400">
            Every card and chart explicitly indicates provenance: Live, Historical, Reference, or Unavailable. If an upstream API times out, we surface the honest error state.
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5 space-y-2">
          <Cpu className="h-5 w-5 text-sky-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Secure Architecture</h2>
          <p className="text-xs leading-relaxed text-slate-400">
            External APIs and AI synthesis run exclusively through server-side Next.js Route Handlers with Zod input validation, timeouts, and caching. No secrets reach client bundles.
          </p>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <Database className="h-5 w-5 text-cyan-400" aria-hidden="true" />
          Verified Public Data Sources
        </h2>
        <div className="atlas-table-wrapper">
          <table className="atlas-table w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] font-mono uppercase tracking-wider text-slate-400">
                <th scope="col" className="px-3 py-2.5">Source</th>
                <th scope="col" className="px-3 py-2.5">Domain</th>
                <th scope="col" className="px-3 py-2.5">Freshness</th>
                <th scope="col" className="px-3 py-2.5">Auth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {DATA_SOURCES.map((s) => (
                <tr key={s.name}>
                  <th scope="row" className="px-3 py-3 font-medium text-white">
                    <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-cyan-300 underline-offset-2 hover:underline">
                      {s.name}
                    </a>
                  </th>
                  <td className="px-3 py-3 text-slate-300">{s.domain}</td>
                  <td className="px-3 py-3 font-mono text-cyan-300">{s.freshness}</td>
                  <td className="px-3 py-3 text-emerald-300">{s.authRequired ? "Key Required" : "Open Public"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
