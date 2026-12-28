"use client";

import { useEffect, useState } from "react";
import type { MapsMetaResponse } from "@/lib/maps/config";

let cachedMeta: MapsMetaResponse | null = null;
let inflightMeta: Promise<MapsMetaResponse | null> | null = null;

async function fetchMapsMeta(): Promise<MapsMetaResponse | null> {
  if (cachedMeta) return cachedMeta;
  if (!inflightMeta) {
    inflightMeta = fetch("/api/maps/meta")
      .then((res) => (res.ok ? (res.json() as Promise<MapsMetaResponse>) : null))
      .then((data) => {
        if (data) cachedMeta = data;
        return data;
      })
      .catch(() => null)
      .finally(() => {
        inflightMeta = null;
      });
  }
  return inflightMeta;
}

export function useMapsMeta(): MapsMetaResponse | null {
  const [meta, setMeta] = useState<MapsMetaResponse | null>(cachedMeta);

  useEffect(() => {
    if (cachedMeta) return;
    let active = true;
    void fetchMapsMeta().then((data) => {
      if (active && data) setMeta(data);
    });
    return () => {
      active = false;
    };
  }, []);

  return meta;
}
