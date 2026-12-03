"use server";

import { checkDevice, getNotificationChoices } from "./push-actions";
import { getCategories, getRecentlyDeleted } from "./task-actions";

// Everything the Settings sheet shows when it opens, in ONE request (step
// 2b). It used to be four: Recently deleted, Categories, "is this device
// still set up for notifications?", then the notification choices. The
// browser sends a page's server requests one after another, never at the
// same time, so the four queued up (about 0.15 s each when the server is
// awake, much more when it isn't), and the sheet showed "…" and "Loading
// your choices…" meanwhile. Here the server does all four side by side.
//
// Nothing is cached: it's read fresh every time Settings opens, so a change
// made on another device shows. Each part keeps its own error, so one
// failing doesn't blank the others (same messages as before).
//
// endpoint: this device's notification address, or null when it has none
// (notifications never turned on here, or not allowed).
export async function loadSettings(endpoint: unknown) {
  const [bin, categories, choices, device] = await Promise.all([
    getRecentlyDeleted(),
    getCategories(),
    getNotificationChoices(),
    typeof endpoint === "string" ? checkDevice(endpoint) : Promise.resolve(null),
  ]);
  return { bin, categories, choices, device };
}

export type SettingsLoad = Awaited<ReturnType<typeof loadSettings>>;
