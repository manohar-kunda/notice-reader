const CACHE_NAME = "notice-reader-shell-v6";
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/languages.js",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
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
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache or intercept API responses
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for static PNG icons
  if (url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png") {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first for HTML/navigations, scripts, stylesheets, and hashed Vite assets
  // so deployments arrive immediately and stale cached HTML never references deleted chunks.
  const isNavigation = request.mode === "navigate";
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          // Only fall back to index.html for navigation requests — never serve HTML for missing JS/CSS chunks.
          return isNavigation ? caches.match("/index.html") : Response.error();
        })
      )
  );
});
