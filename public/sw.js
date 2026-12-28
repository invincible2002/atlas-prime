const CACHE_NAME = "atlas-prime-shell-v2";
const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/data/countries-50m.json",
  "/data/tectonic-plates.json",
  "/textures/earth-day.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache visitor counter or real-time live API mutations
  if (url.pathname.startsWith("/api/visitors")) return;

  // API endpoints: network-first with cache fallback when offline
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || Response.error()))
    );
    return;
  }

  // Static datasets, textures, icons, and fonts: stale-while-revalidate
  if (
    url.pathname.startsWith("/data/") ||
    url.pathname.startsWith("/textures/") ||
    url.pathname.startsWith("/icons/")
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Navigation requests: network-first with cached fallback or clean offline notice
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response(
            "<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>ATLAS PRIME Offline</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#03060d;color:#e2e8f0;font-family:system-ui,sans-serif;text-align:center;padding:24px}h1{color:#22d3ee;letter-spacing:.12em}p{max-width:420px;color:#94a3b8;line-height:1.5}</style></head><body><div><h1>ATLAS PRIME</h1><p>You appear to be offline. Cached datasets remain available once reconnected. Please check your internet connection and reload.</p></div></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        })
    );
  }
});
