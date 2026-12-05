const CACHE_NAME = "tasklyn-v12";
// Small, always-needed assets only. The intro video is NOT handled by the SW:
// media requests use HTTP Range, and answering them with a cached full 200
// response breaks playback on iOS Safari. The browser HTTP cache serves it.
const STATIC_ASSETS = [
  "/manifest.json",
  "/favicon.svg",
  "/T.PNG",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-16.png",
  "/icons/favicon-32.png",
  "/icons/favicon-48.png",
];

// Immutable or rarely-changing static files that are safe to serve cache-first.
const isCacheableAsset = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/icons/") ||
  /\.(?:png|jpe?g|svg|webp|avif|ico|woff2?)$/i.test(url.pathname);

// Force skip waiting on install — activate immediately
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(STATIC_ASSETS).catch((err) => {
          console.error("[SW] Failed to pre-cache assets:", err);
        }),
      )
      .then(() => self.skipWaiting()),
  );
});

// Clean up ALL old caches and claim all clients
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      // Navigation preload: the HTML request starts in parallel with the SW
      // boot instead of waiting for it (faster cold starts, esp. the PWA).
      .then(() =>
        self.registration.navigationPreload
          ? self.registration.navigationPreload.enable().catch(() => {})
          : undefined,
      )
      .then(() => self.clients.claim()),
  );
});

// Allow clients to force-activate a waiting service worker
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Only two strategies, applied narrowly:
//  - HTML navigations: network-first (latest deploy), cached copy offline.
//  - Hashed build assets / icons / fonts / images: cache-first.
// Everything else (API routes, RSC payloads, video, Firebase) goes straight to
// the network untouched — caching those served stale data and broke media.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.searchParams.has("_rsc") || req.headers.get("RSC")) return;
  if (req.headers.get("range")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preloaded = await event.preloadResponse;
          const response = preloaded || (await fetch(req));
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return response;
        } catch {
          const cached = (await caches.match(req)) || (await caches.match("/dashboard"));
          return cached || new Response("Offline", { status: 503, statusText: "Offline" });
        }
      })(),
    );
    return;
  }

  if (!isCacheableAsset(url)) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return response;
      });
    }),
  );
});

// Optional: Firebase Cloud Messaging — only load if scripts are available.
// A 404 on these external scripts was spamming the console and breaking SW.
let messaging = null;
try {
  self.importScripts(
    "https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js",
  );
  self.importScripts(
    "https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js",
  );

  const firebaseConfig = {
    apiKey: "AIzaSyCKZQKXkOw2rTTuDd16hR6f9xa2m8qIQhM",
    authDomain: "tasklyn-51996.firebaseapp.com",
    projectId: "tasklyn-51996",
    storageBucket: "tasklyn-51996.firebasestorage.app",
    messagingSenderId: "594302321618",
    appId: "1:594302321618:web:8c275079dc68bcd3acfe0b",
  };

  firebase.initializeApp(firebaseConfig);
  messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const { title, body, icon } = payload.notification || {};
    self.registration.showNotification(title || "Tasklyn", {
      body: body || "",
      icon: icon || "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.data?.taskId || "tasklyn",
      data: payload.data,
    });
  });
} catch (swErr) {
  console.warn("[SW] Firebase messaging scripts not loaded:", swErr);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const path =
    data.actionUrl ||
    (data.listId ? `/lists/${data.listId}` : "/notifications");
  const targetUrl = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const existingClient = clientList.find((client) =>
          client.url.startsWith(self.location.origin),
        );
        if (existingClient) {
          existingClient.navigate(targetUrl);
          return existingClient.focus();
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
