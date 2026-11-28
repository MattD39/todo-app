"use server";

import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ChoicesError, type NotificationChoices } from "@/lib/notification-choices";
import { getChoices, saveChoices } from "@/lib/notification-settings";
import { PushError, isDeviceSaved, removeDevice, saveDevice, sendTestTo } from "@/lib/push";

// What the Notifications part of Settings calls. Each returns an error message
// that's safe to show, or null when it worked.

export async function turnOnDevice(device: unknown): Promise<{ error: string | null }> {
  return attempt("turn on notifications", () => saveDevice(device));
}

export async function turnOffDevice(endpoint: unknown): Promise<{ error: string | null }> {
  return attempt("turn off notifications", () => removeDevice(endpoint));
}

export async function sendTestNotification(endpoint: unknown): Promise<{ error: string | null }> {
  return attempt("send the test notification", () => sendTestTo(endpoint));
}

// null = couldn't check (e.g. offline), so the screen keeps what it knows.
export async function checkDevice(endpoint: unknown): Promise<{ saved: boolean | null }> {
  try {
    return { saved: await isDeviceSaved(endpoint) };
  } catch (error) {
    unstable_rethrow(error);
    return { saved: null };
  }
}

// Your notification choices, and the time zone they use (the one saved on
// your account; null if it hasn't been saved yet).
export async function getNotificationChoices(): Promise<
  { choices: NotificationChoices; timeZone: string | null; error: null } | { error: string }
> {
  try {
    const user = await getCurrentUser();
    return { choices: await getChoices(), timeZone: user.timeZone, error: null };
  } catch (error) {
    unstable_rethrow(error);
    console.error("Couldn't load notification choices", error);
    return { error: "Couldn't load your notification choices. Check your connection and try again." };
  }
}

// Saves one change; returns all the choices as saved.
export async function saveNotificationChoices(
  changes: unknown,
): Promise<{ choices: NotificationChoices; error: null } | { error: string }> {
  try {
    return { choices: await saveChoices(changes), error: null };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ChoicesError) return { error: error.message };
    console.error("Couldn't save notification choices", error);
    return { error: "Couldn't save that change. Check your connection and try again." };
  }
}

async function attempt(verb: string, work: () => Promise<void>): Promise<{ error: string | null }> {
  try {
    await work();
    return { error: null };
  } catch (error) {
    // An expired login "throws" a redirect to /login: let Next.js carry it out.
    unstable_rethrow(error);
    if (error instanceof PushError) return { error: error.message };
    console.error(`Couldn't ${verb}`, error);
    return { error: `Couldn't ${verb}. Check your connection and try again.` };
  }
}
