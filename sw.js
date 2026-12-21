/* ==========================================================================
   Service Worker - 100% Offline Cache (App Shell + Fonts + Data + Images)
   ========================================================================== */
const CACHE_NAME = "on-thi-hang-b-cache-v7";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/app.js",
  "./data/questions.json",
  "./fonts/SNPro-Regular.woff2",
  "./fonts/SNPro-Semibold.woff2",
  "./fonts/SNPro-Bold.woff2",
  "./fonts/SNPro-Heavy.woff2",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

let isPrecachingImages = false;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Network-first for HTML/CSS/JS so updates apply immediately; Cache-first for fonts/images/data
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  const isCodeAsset =
    event.request.mode === "navigate" ||
    /\.(html|css|js|json)$/i.test(reqUrl.pathname) && !reqUrl.pathname.endsWith("/questions.json");

  if (isCodeAsset) {
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkRes;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkRes;
      });
    })
  );
});

// Background batch precaching for all 318 WebP traffic-sign & diagram images
self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "PRECACHE_IMAGES") return;
  const urls = Array.isArray(event.data.urls) ? event.data.urls : [];
  if (urls.length === 0 || isPrecachingImages) return;

  isPrecachingImages = true;
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        const batchSize = 24;
        for (let i = 0; i < urls.length; i += batchSize) {
          const slice = urls.slice(i, i + batchSize);
          await Promise.all(
            slice.map(async (relUrl) => {
              const matched = await cache.match(relUrl);
              if (!matched) {
                const res = await fetch(relUrl);
                if (res.ok) await cache.put(relUrl, res);
              }
            })
          );
        }
        const clients = await self.clients.matchAll({ type: "window" });
        clients.forEach((client) => client.postMessage({ type: "OFFLINE_READY" }));
      } finally {
        isPrecachingImages = false;
      }
    })()
  );
});
