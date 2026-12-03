"use client";

import { loadSettings, type SettingsLoad } from "@/app/settings-actions";

// Starts loading everything the Settings sheet shows, in one request (step
// 2b, see src/app/settings-actions.ts). Called the moment the gear is tapped,
// so the answer is on its way while the sheet slides up. Each part of the
// sheet waits for its own piece of the same answer.
export function startSettingsLoad(): Promise<SettingsLoad> {
  return (async () => {
    const endpoint = await thisDeviceEndpoint();
    try {
      return await loadSettings(endpoint);
    } catch {
      // No signal at all: every part says so, as each did before.
      return {
        bin: { error: "Couldn't load Recently deleted. Check your connection and try again." },
        categories: { error: "Couldn't load your categories. Check your connection and try again." },
        choices: { error: "Couldn't load your notification choices. Check your connection and try again." },
        device: null,
      };
    }
  })();
}

// This device's notification address, if notifications are allowed and it
// has one (checked here in the browser, no request). null otherwise.
async function thisDeviceEndpoint(): Promise<string | null> {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return null;
    if (Notification.permission !== "granted") return null;
    const worker = await navigator.serviceWorker.getRegistration("/");
    const subscription = await worker?.pushManager.getSubscription();
    return subscription?.endpoint ?? null;
  } catch {
    return null;
  }
}
