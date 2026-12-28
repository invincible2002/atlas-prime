"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";

const VISITOR_FLAG_KEY = "atlas_prime_visitor_v2";
const POLL_INTERVAL_MS = 20_000;

interface VisitorResponse {
  count: number | null;
  source: "supabase" | "abacus" | "local" | "unavailable";
}

export function VisitorCounter() {
  const [count, setCount] = useState<number | null>(null);
  const [source, setSource] = useState<VisitorResponse["source"] | null>(null);

  useEffect(() => {
    let active = true;
    let alreadyCounted = false;
    try {
      alreadyCounted = localStorage.getItem(VISITOR_FLAG_KEY) === "1";
    } catch {
      alreadyCounted = false;
    }

    const fetchCount = (method: "GET" | "POST") => {
      fetch("/api/visitors", { method, cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: VisitorResponse | null) => {
          if (!active || !data) return;
          if (typeof data.count === "number") {
            setCount(data.count);
            setSource(data.source);
            try {
              localStorage.setItem(VISITOR_FLAG_KEY, "1");
            } catch {
              // ignore storage errors
            }
          }
        })
        .catch(() => {
          // leave unavailable state quietly
        });
    };

    // Only attempt increment on genuinely new visit (server also enforces HttpOnly cookie)
    fetchCount(alreadyCounted ? "GET" : "POST");

    const pollId = window.setInterval(() => fetchCount("GET"), POLL_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(pollId);
    };
  }, []);

  const title =
    source === "supabase"
      ? "Persistent Supabase visitor counter"
      : source === "abacus"
        ? "Global persistent visitor counter"
        : source === "local"
          ? "Local runtime visitor counter"
          : "Site visitor counter";

  return (
    <span
      title={title}
      className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-500/[0.08] px-3 py-1 font-mono text-[11px] text-slate-200 tabular-nums"
      aria-live="polite"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
      <Users className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
      <span>
        visitors :{" "}
        <span className="font-semibold text-cyan-300">
          {count !== null ? count.toLocaleString("en-US") : "—"}
        </span>
      </span>
    </span>
  );
}
