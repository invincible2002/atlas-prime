"use client";

import dynamic from "next/dynamic";
import { Suspense, useSyncExternalStore } from "react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { GlobeFallback } from "@/components/globe/GlobeFallback";
import type { EarthCanvasProps } from "@/components/globe/EarthCanvas";

const EarthCanvasDynamic = dynamic(
  () => import("@/components/globe/EarthCanvas").then((mod) => mod.EarthCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-transparent">
        <div className="flex flex-col items-center gap-3">
          <div className="h-14 w-14 rounded-full border-2 border-cyan-400/20 border-t-cyan-400 animate-spin" />
          <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-300/80">
            Initializing 3D Earth
          </span>
        </div>
      </div>
    ),
  }
);

function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const ctx =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return Boolean(ctx);
  } catch {
    return false;
  }
}

const emptySubscribe = () => () => {};

export function GlobeViewport(props: EarthCanvasProps) {
  const webglState = useSyncExternalStore(
    emptySubscribe,
    () => (detectWebGL() ? "ok" : "unavailable"),
    () => "hydrating"
  );

  if (webglState === "hydrating") {
    return (
      <div className={props.className ?? "h-full w-full flex items-center justify-center"}>
        <div className="h-12 w-12 rounded-full border-2 border-cyan-400/20 border-t-cyan-400 animate-spin" />
      </div>
    );
  }

  if (webglState === "unavailable") {
    return (
      <GlobeFallback
        hubs={props.hubs}
        selectedHub={props.selectedHub}
        onSelectHub={props.onSelectHub}
        className={props.className}
      />
    );
  }

  return (
    <ErrorBoundary
      label="3D Earth Renderer"
      fallback={
        <GlobeFallback
          hubs={props.hubs}
          selectedHub={props.selectedHub}
          onSelectHub={props.onSelectHub}
          className={props.className}
        />
      }
    >
      <Suspense fallback={<GlobeFallback hubs={props.hubs} className={props.className} />}>
        <EarthCanvasDynamic {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}
