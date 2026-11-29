"use client";

import { useEffect } from "react";

// Installs the service worker (public/sw.js) that shows the "You're offline"
// page and notifications. Browsers without service workers simply skip it.
//
// Also listens for the service worker asking this page to go somewhere: when
// you tap a notification while the app is already open and the worker
// couldn't move the window itself, it sends {type: "open-url", url}.
export function ServiceWorkerSetup() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      // updateViaCache "none": always check the server for a newer sw.js.
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Not fatal: the app works the same, just without the offline page.
      });

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (data?.type !== "open-url" || typeof data.url !== "string") return;
      let url: URL;
      try {
        url = new URL(data.url, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return; // only screens of this app
      window.location.assign(url.href);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    navigator.serviceWorker.startMessages(); // deliver any message that arrived while the page was loading
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  return null;
}
