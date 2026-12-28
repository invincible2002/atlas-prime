"use client";

import { useEffect, useRef } from "react";
import type * as maplibregl from "maplibre-gl";
import type { AtmosphericGrid } from "@/types";

interface AtmosphericOverlayProps {
  mapRef: React.RefObject<maplibregl.Map | null>;
  grid: AtmosphericGrid | null;
  showClouds: boolean;
  showWind: boolean;
  showRainFx: boolean;
  playing: boolean;
  speedMultiplier: number;
  opacity?: number;
}

interface SampledWeather {
  u: number; // eastbound km/h
  v: number; // northbound km/h
  speed: number;
  cloudPct: number;
  precipMm: number;
}

function wrapLng(lng: number): number {
  let x = lng;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

function sampleGrid(grid: AtmosphericGrid, lng: number, lat: number): SampledWeather {
  const { cols, rows, minLat, maxLat, minLng, maxLng, points } = grid;
  const clampedLat = Math.max(minLat, Math.min(maxLat, lat));
  const clampedLng =
    maxLng - minLng >= 280
      ? Math.max(minLng, Math.min(maxLng, wrapLng(lng)))
      : Math.max(minLng, Math.min(maxLng, lng));

  const gx = cols > 1 ? ((clampedLng - minLng) / (maxLng - minLng)) * (cols - 1) : 0;
  const gy = rows > 1 ? ((clampedLat - minLat) / (maxLat - minLat)) * (rows - 1) : 0;

  const c0 = Math.floor(gx);
  const c1 = Math.min(cols - 1, c0 + 1);
  const r0 = Math.floor(gy);
  const r1 = Math.min(rows - 1, r0 + 1);
  const tx = gx - c0;
  const ty = gy - r0;

  const toUV = (idx: number) => {
    const pt = points[idx];
    const rad = (pt.windDirectionDeg * Math.PI) / 180;
    return {
      u: -pt.windSpeedKmh * Math.sin(rad),
      v: -pt.windSpeedKmh * Math.cos(rad),
      cloud: pt.cloudCoverPct,
      precip: pt.precipitationMm,
    };
  };

  const p00 = toUV(r0 * cols + c0);
  const p10 = toUV(r0 * cols + c1);
  const p01 = toUV(r1 * cols + c0);
  const p11 = toUV(r1 * cols + c1);

  const bilerp = (a: number, b: number, c: number, d: number) =>
    a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;

  const u = bilerp(p00.u, p10.u, p01.u, p11.u);
  const v = bilerp(p00.v, p10.v, p01.v, p11.v);
  return {
    u,
    v,
    speed: Math.hypot(u, v),
    cloudPct: bilerp(p00.cloud, p10.cloud, p01.cloud, p11.cloud),
    precipMm: bilerp(p00.precip, p10.precip, p01.precip, p11.precip),
  };
}

function windColor(speed: number): string {
  if (speed > 44) return "rgba(251, 146, 60, 0.92)";
  if (speed > 26) return "rgba(250, 204, 21, 0.85)";
  if (speed > 12) return "rgba(34, 211, 238, 0.82)";
  return "rgba(125, 211, 252, 0.56)";
}

interface WindParticle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface CloudPuff {
  x: number;
  y: number;
  radius: number;
  phase: number;
  age: number;
  maxAge: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

export function AtmosphericOverlay({
  mapRef,
  grid,
  showClouds,
  showWind,
  showRainFx,
  playing,
  speedMultiplier,
  opacity = 1,
}: AtmosphericOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({
    grid,
    showClouds,
    showWind,
    showRainFx,
    playing,
    speedMultiplier,
  });

  useEffect(() => {
    stateRef.current = {
      grid,
      showClouds,
      showWind,
      showRainFx,
      playing,
      speedMultiplier,
    };
  }, [grid, showClouds, showWind, showRainFx, playing, speedMultiplier]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Dedicated offscreen canvas for fading wind streamline trails without obscuring the map
    const trailCanvas = document.createElement("canvas");
    const trailCtx = trailCanvas.getContext("2d");
    if (!trailCtx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      trailCanvas.width = Math.max(1, Math.floor(width * dpr));
      trailCanvas.height = Math.max(1, Math.floor(height * dpr));
      trailCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const particles: WindParticle[] = Array.from({ length: 240 }, () => ({
      x: Math.random() * Math.max(1, width),
      y: Math.random() * Math.max(1, height),
      age: Math.floor(Math.random() * 75),
      maxAge: 55 + Math.floor(Math.random() * 55),
    }));

    const clouds: CloudPuff[] = Array.from({ length: 95 }, (_, i) => ({
      x: Math.random() * Math.max(1, width),
      y: Math.random() * Math.max(1, height),
      radius: 26 + (i % 5) * 14 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      age: Math.floor(Math.random() * 320),
      maxAge: 280 + Math.floor(Math.random() * 240),
    }));

    const drops: RainDrop[] = Array.from({ length: 130 }, () => ({
      x: Math.random() * Math.max(1, width),
      y: Math.random() * Math.max(1, height),
      len: 7 + Math.random() * 9,
      speed: 2.6 + Math.random() * 2.4,
    }));

    const clearTrails = () => {
      trailCtx.clearRect(0, 0, width, height);
    };

    let boundMap: maplibregl.Map | null = null;
    const onMapMove = () => clearTrails();
    const bindMapIfReady = () => {
      const m = mapRef.current;
      if (m && m !== boundMap) {
        if (boundMap) {
          boundMap.off("move", onMapMove);
          boundMap.off("zoom", onMapMove);
        }
        boundMap = m;
        boundMap.on("move", onMapMove);
        boundMap.on("zoom", onMapMove);
      }
    };

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastTime = performance.now();

    const drawCloudPuff = (x: number, y: number, r: number, alpha: number) => {
      const grad = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
      grad.addColorStop(0, `rgba(226, 232, 240, ${alpha})`);
      grad.addColorStop(0.45, `rgba(203, 213, 225, ${alpha * 0.58})`);
      grad.addColorStop(1, "rgba(148, 163, 184, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      bindMapIfReady();

      const dt = Math.min(0.06, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      const { grid: g, showClouds: sc, showWind: sw, showRainFx: sr, playing: pl, speedMultiplier: spd } =
        stateRef.current;

      ctx.clearRect(0, 0, width, height);
      if (!g || (!sc && !sw && !sr) || !boundMap || width < 10 || height < 10) {
        clearTrails();
        return;
      }

      const moveScale = pl && !reducedMotion ? dt * spd : 0;

      // 1. Live Drifting Cloud Cover Layer (driven by Open-Meteo cloud_cover % & wind vector)
      if (sc) {
        for (const c of clouds) {
          const ll = boundMap.unproject([c.x, c.y]);
          const w = sampleGrid(g, ll.lng, ll.lat);
          if (moveScale > 0) {
            c.x += w.u * 0.9 * moveScale;
            c.y -= w.v * 0.9 * moveScale;
            c.age += 1;
            if (c.x < -c.radius) c.x = width + c.radius;
            if (c.x > width + c.radius) c.x = -c.radius;
            if (c.y < -c.radius) c.y = height + c.radius;
            if (c.y > height + c.radius) c.y = -c.radius;
            if (c.age >= c.maxAge) {
              c.x = Math.random() * width;
              c.y = Math.random() * height;
              c.age = 0;
            }
          }

          if (w.cloudPct >= 18) {
            const lifeFade =
              c.age < 30 ? c.age / 30 : c.age > c.maxAge - 30 ? (c.maxAge - c.age) / 30 : 1;
            const intensity = Math.min(1, (w.cloudPct - 15) / 85);
            const alpha = Math.max(0, intensity * 0.24 * lifeFade);
            const r = c.radius * (0.85 + intensity * 0.45);
            // Multi-lobe soft puff for realistic drifting cloud silhouette
            drawCloudPuff(c.x, c.y, r, alpha);
            drawCloudPuff(
              c.x + Math.cos(c.phase) * r * 0.42,
              c.y + Math.sin(c.phase) * r * 0.22,
              r * 0.72,
              alpha * 0.75
            );
          }
        }
      }

      // 2. Live Animated Wind Streamlines (fading transparent trail buffer)
      if (sw) {
        if (moveScale > 0) {
          trailCtx.save();
          trailCtx.globalCompositeOperation = "destination-out";
          trailCtx.fillStyle = "rgba(0, 0, 0, 0.075)";
          trailCtx.fillRect(0, 0, width, height);
          trailCtx.restore();
        } else {
          clearTrails();
        }

        trailCtx.lineWidth = 1.25;
        trailCtx.lineCap = "round";

        for (const p of particles) {
          const ll = boundMap.unproject([p.x, p.y]);
          const w = sampleGrid(g, ll.lng, ll.lat);
          const stepX = w.u * 2.15 * (moveScale > 0 ? moveScale : 0.04);
          const stepY = -w.v * 2.15 * (moveScale > 0 ? moveScale : 0.04);
          const nx = p.x + stepX;
          const ny = p.y + stepY;

          trailCtx.strokeStyle = windColor(w.speed);
          trailCtx.beginPath();
          trailCtx.moveTo(p.x, p.y);
          trailCtx.lineTo(nx, ny);
          trailCtx.stroke();

          if (moveScale > 0) {
            p.x = nx;
            p.y = ny;
            p.age += 1;
            if (p.age >= p.maxAge || p.x < -10 || p.x > width + 10 || p.y < -10 || p.y > height + 10) {
              p.x = Math.random() * width;
              p.y = Math.random() * height;
              p.age = 0;
            }
          }
        }

        ctx.drawImage(trailCanvas, 0, 0, width, height);
      } else {
        clearTrails();
      }

      // 3. Live Precipitation Rain Streaks (strictly where Open-Meteo reports active precip > 0.05 mm)
      if (sr) {
        ctx.lineWidth = 1.2;
        for (const d of drops) {
          const ll = boundMap.unproject([d.x, d.y]);
          const w = sampleGrid(g, ll.lng, ll.lat);

          if (w.precipMm > 0.05) {
            const strength = Math.min(1, w.precipMm / 1.8);
            const dx = (w.u * 0.14) || 1.2;
            const dy = d.len + strength * 6;
            ctx.strokeStyle = `rgba(125, 211, 252, ${0.38 + strength * 0.45})`;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + dx, d.y + dy);
            ctx.stroke();
          }

          if (moveScale > 0) {
            d.x += (w.u * 0.9 + 12) * moveScale;
            d.y += d.speed * 42 * moveScale;
            if (d.y > height + 20 || d.x < -20 || d.x > width + 20) {
              d.x = Math.random() * width;
              d.y = -Math.random() * 40;
            }
          }
        }
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      if (boundMap) {
        boundMap.off("move", onMapMove);
        boundMap.off("zoom", onMapMove);
      }
    };
  }, [mapRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ opacity }}
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full transition-opacity duration-100"
    />
  );
}
