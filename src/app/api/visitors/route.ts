import { NextResponse } from "next/server";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fetchWithTimeout } from "@/lib/api/http";

const NAMESPACE = process.env.VISITOR_COUNTER_NAMESPACE || "atlas-prime-invincible2002";
const KEY = "visits";
const LOCAL_FILE = join(tmpdir(), "atlas-prime-visitors.json");

interface VisitorPayload {
  count: number | null;
  source: "supabase" | "abacus" | "local" | "unavailable";
  updatedAt: string;
}

function readLocalCount(): number {
  try {
    if (!existsSync(LOCAL_FILE)) return 0;
    const raw = JSON.parse(readFileSync(LOCAL_FILE, "utf8")) as { count?: number };
    return typeof raw.count === "number" && Number.isFinite(raw.count) && raw.count >= 0
      ? Math.floor(raw.count)
      : 0;
  } catch {
    return 0;
  }
}

function writeLocalCount(next: number): number {
  try {
    mkdirSync(tmpdir(), { recursive: true });
    writeFileSync(LOCAL_FILE, JSON.stringify({ count: next, updatedAt: new Date().toISOString() }));
  } catch {
    // ignore read-only FS
  }
  return next;
}

async function querySupabase(increment: boolean): Promise<number | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  try {
    if (increment) {
      const res = await fetchWithTimeout(
        `${url}/rest/v1/rpc/increment_site_visitors`,
        {
          method: "POST",
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: "{}",
        },
        5000
      );
      if (!res.ok) return null;
      const val = await res.json();
      return typeof val === "number" && Number.isFinite(val) ? Math.floor(val) : null;
    }

    const res = await fetchWithTimeout(
      `${url}/rest/v1/site_metrics?key=eq.visitors&select=value`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
      },
      5000
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ value?: number }>;
    const val = rows?.[0]?.value;
    return typeof val === "number" && Number.isFinite(val) ? Math.floor(val) : null;
  } catch {
    return null;
  }
}

async function queryAbacus(increment: boolean): Promise<number | null> {
  try {
    const endpoint = increment ? "hit" : "get";
    const res = await fetchWithTimeout(
      `https://abacus.jasoncameron.dev/${endpoint}/${encodeURIComponent(NAMESPACE)}/${encodeURIComponent(KEY)}`,
      { cache: "no-store" },
      5000
    );
    if (!res.ok) {
      // Abacus returns 404 before first hit when reading
      if (!increment && res.status === 404) return 0;
      return null;
    }
    const json = (await res.json()) as { value?: number };
    return typeof json.value === "number" && Number.isFinite(json.value)
      ? Math.floor(json.value)
      : null;
  } catch {
    return null;
  }
}

async function resolveVisitors(increment: boolean): Promise<VisitorPayload> {
  const updatedAt = new Date().toISOString();

  // 1. Supabase Postgres (preferred when configured)
  const sb = await querySupabase(increment);
  if (sb !== null) {
    return { count: sb, source: "supabase", updatedAt };
  }

  // 2. Zero-config persistent counter API (works across Vercel serverless cold starts)
  const ab = await queryAbacus(increment);
  if (ab !== null) {
    return { count: ab, source: "abacus", updatedAt };
  }

  // 3. Local runtime file fallback
  const localCurrent = readLocalCount();
  const next = increment ? writeLocalCount(localCurrent + 1) : localCurrent;
  return { count: next, source: "local", updatedAt };
}

export async function GET() {
  const payload = await resolveVisitors(false);
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function POST() {
  const payload = await resolveVisitors(true);
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
