const SHELL_CACHE = "krikbuzz-shell-v4";
const DATA_CACHE = "krikbuzz-data-v4";
const SHELL_ASSETS = ["/", "/index.html", "/manifest.webmanifest", "/favicon.png", "/krikbuzz-logo-dark.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Handle server-sent Web Push payloads for wickets / milestones when app is closed.
self.addEventListener("push", (event) => {
  let payload = {
    title: "Krikbuzz Live",
    body: "Match update available.",
    tag: "krikbuzz-update",
    url: "/matches/demo/live",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        tag: parsed.tag || payload.tag,
        url: parsed.url || payload.url,
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/favicon.png",
      badge: "/favicon.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    }),
  );
});

// Clicking a wicket notification focuses an existing tab or opens the live match.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/matches/demo/live";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client && client.url !== targetUrl) {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.pathname.startsWith("/ws")) return;

  // Network-first for live scorecard, commentary balls, reports, and team catalog
  // so offline users can still inspect the full last-synced scorecard.
  if (
    url.pathname === "/api/matches" ||
    url.pathname === "/api/teams" ||
    /^\/api\/matches\/[^/]+\/(stats|report|summaries|balls)$/.test(url.pathname)
  ) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
    return;
  }

  // Never cache mutating/authenticated, chat, or ask API routes.
  if (url.pathname.startsWith("/api/")) return;

  // App shell navigation: network-first, fallback to cached index.html offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", copy));
          }
          return res;
        })
        .catch(async () => (await caches.match("/index.html")) || Response.error()),
    );
    return;
  }

  // Let cross-origin assets (player photos, fonts, etc.) bypass the SW cache handler.
  if (url.origin !== self.location.origin) return;

  // Static assets: stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || networkFetch;
    }),
  );
});
