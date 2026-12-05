// The service worker: a small script the phone or browser keeps for this app
// and runs alongside it, even when the app is closed. It has two jobs:
//   1. If you open a page with no internet connection, show the "You're
//      offline" page instead of a browser error.
//   2. Show notifications the server sends (and open the app when you tap one).
//
// On purpose it does NOT save copies of your task pages. They'd go out of date
// and they contain your data, so pages always come fresh from the server.

// Change the version when offline.html changes, so phones fetch the new copy.
const CACHE = "offline-v1";
const OFFLINE_URL = "/offline.html";

// First install: save the offline page so it's ready before it's ever needed.
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL)));
  // Take over straight away instead of waiting for every tab to close.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Remove copies saved by older versions of this file.
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
      // Lets the page request start while this worker is still waking up, so
      // pages don't load any slower because of it.
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  // Only whole-page loads. Everything else (data, images, scripts, form
  // submissions) goes to the network exactly as if this file didn't exist.
  if (event.request.mode !== "navigate") return;

  event.respondWith(
    (async () => {
      try {
        const preloaded = await event.preloadResponse;
        if (preloaded) return preloaded;
        return await fetch(event.request);
      } catch {
        // No connection (the server can't be reached at all).
        const cache = await caches.open(CACHE);
        return (await cache.match(OFFLINE_URL)) ?? Response.error();
      }
    })(),
  );
});

// ─── Notifications ───────────────────────────────────────────────────────────

// The server sent a notification. It arrives as { title, body, url }.
// Every push must show something: iPhone stops delivering to apps that
// receive pushes without showing them, so a broken one still shows a plain
// message rather than nothing.
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Not JSON: fall back to the plain message below.
  }
  const title = typeof message.title === "string" && message.title ? message.title : "Donely";
  const body = typeof message.body === "string" ? message.body : "";
  const url = typeof message.url === "string" && message.url.startsWith("/") ? message.url : "/";
  event.waitUntil(self.registration.showNotification(title, { body, data: { url }, icon: "/app-icon.png" }));
});

// Tapping a notification: go to the app (an open window if there is one,
// otherwise a new one), on the screen the notification is about.
//
// With the app already open, it moves the window to the notification's
// screen FIRST and brings it to the front SECOND, each on its own. Bringing
// it to the front can be refused (on a locked iPhone, unlocking takes too
// long and the phone says no); that used to stop everything, so the app
// came up by itself but stayed on the screen it was on. If the move itself
// doesn't work, the page is asked to go there on its own (see
// src/app/service-worker-setup.tsx).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const client = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (!client) {
        await self.clients.openWindow(url);
        return;
      }
      let moved = false;
      if ("navigate" in client) moved = !!(await client.navigate(url).catch(() => null));
      if (!moved) client.postMessage({ type: "open-url", url });
      await client.focus().catch(() => {});
    })(),
  );
});
