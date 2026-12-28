"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X, Bot, Settings, User } from "lucide-react";
import { AtlasLogo } from "@/components/ui/AtlasLogo";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { AlertCenter } from "@/components/layout/AlertCenter";
import { cn } from "@/lib/utilities/cn";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/dashboard", label: "Global Intelligence" },
  { href: "/globe", label: "Earth Explorer" },
  { href: "/countries", label: "Countries" },
  { href: "/news", label: "Live Data" },
  { href: "/analytics", label: "Analytics" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#03060d]/82 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-cyan-400"
          aria-label="ATLAS PRIME Home"
        >
          <AtlasLogo />
        </Link>

        <nav aria-label="Primary" className="hidden xl:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href) ||
                  (item.href === "/news" &&
                    (pathname.startsWith("/weather") || pathname.startsWith("/satellites")));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap",
                  active
                    ? "bg-cyan-400/12 text-cyan-300 border border-cyan-400/30"
                    : "text-slate-300 hover:text-white hover:bg-white/[0.05] border border-transparent"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-2">
          <CommandPalette />
          <AlertCenter />
          <Link
            href="/settings"
            aria-label="Preferences & Alert Rules"
            title="Preferences & Alert Rules"
            className={cn(
              "inline-flex items-center justify-center rounded-lg border p-2 transition",
              pathname.startsWith("/settings")
                ? "border-cyan-400/45 bg-cyan-500/15 text-cyan-200"
                : "border-white/15 bg-white/[0.04] text-slate-200 hover:border-cyan-400/45 hover:text-white"
            )}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/assistant"
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
          >
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            <span>AI Analyst</span>
          </Link>
          <Link
            href="/auth"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white transition hover:border-blue-400/50 hover:bg-blue-500/15"
          >
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Login / Sign Up</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 xl:hidden">
          <div className="md:hidden">
            <AlertCenter />
          </div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="inline-flex items-center justify-center rounded-lg border border-white/15 p-2 text-slate-200 hover:bg-white/10"
          >
            {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-nav"
          aria-label="Mobile"
          className="xl:hidden border-t border-white/[0.08] bg-[#040812]/95 px-4 pb-5 pt-3 backdrop-blur-xl"
        >
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "block rounded-lg px-3 py-2 text-sm font-medium",
                      active ? "bg-cyan-400/12 text-cyan-300" : "text-slate-300 hover:bg-white/5 hover:text-white"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                href="/weather"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
              >
                Weather & Environment
              </Link>
            </li>
            <li>
              <Link
                href="/satellites"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
              >
                Satellites &amp; Space
              </Link>
            </li>
            <li>
              <Link
                href="/news?tab=seismic"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
              >
                Seismic Activity (USGS)
              </Link>
            </li>
            <li>
              <Link
                href="/compare"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
              >
                Compare Locations
              </Link>
            </li>
            <li>
              <Link
                href="/settings"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-cyan-200 hover:bg-white/5 hover:text-white"
              >
                Settings &amp; Alert Rules
              </Link>
            </li>
            <li className="pt-2 flex gap-2">
              <Link
                href="/assistant"
                onClick={() => setOpen(false)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200"
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                AI Analyst
              </Link>
              <Link
                href="/auth"
                onClick={() => setOpen(false)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                Login / Sign Up
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
