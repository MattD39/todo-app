"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ChoicesError, type NotificationChoices } from "@/lib/notification-choices";
import { getChoices, saveChoices } from "@/lib/notification-settings";
import {
  PushError,
  checkDeviceHealth,
  isDeviceSaved,
  removeDevice,
  repairDevice,
  saveDevice,
  sendTestTo,
  type DeviceHealth,
} from "@/lib/push";

// What the Notifications part of Settings calls. Each returns an error message
// that's safe to show, or null when it worked.
//
// Turning a device on or off and saving a choice also refresh the screen
// behind Settings, so the task editor's "Reminder at 5:30 PM" hint follows
// the new setup straight away.

// Also returns the account's id when it worked, for the device's note
// (src/components/push-note.ts).
export async function turnOnDevice(device: unknown): Promise<{ error: string | null; account: string | null }> {
  let account: string | null = null;
  const { error } = await attempt(
    "turn on notifications",
    async () => {
      account = await saveDevice(device);
    },
    { refreshAfter: true },
  );
  return { error, account: error ? null : account };
}

export async function turnOffDevice(endpoint: unknown): Promise<{ error: string | null }> {
  return attempt("turn off notifications", () => removeDevice(endpoint), { refreshAfter: true });
}

export async function sendTestNotification(endpoint: unknown): Promise<{ error: string | null }> {
  return attempt("send the test notification", () => sendTestTo(endpoint));
}

// saved: null = couldn't check (e.g. offline), so the screen keeps what it
// knows. account: whose device it is, when saved (for the device's note).
export async function checkDevice(endpoint: unknown): Promise<{ saved: boolean | null; account: string | null }> {
  try {
    return await isDeviceSaved(endpoint);
  } catch (error) {
    unstable_rethrow(error);
    return { saved: null, account: null };
  }
}

// Automatic re-sign-up (src/lib/push.ts explains the rules). Both run in the
// background, so they never show an error: a failure answers "stop" / false
// and the device simply tries again the next time the app opens. They don't
// refresh the screen either, so nothing on it moves.
export async function checkMyDevice(note: unknown, endpoint: unknown): Promise<DeviceHealth> {
  try {
    return await checkDeviceHealth(note, endpoint);
  } catch (error) {
    unstable_rethrow(error);
    return "stop";
  }
}

export async function signUpDeviceAgain(note: unknown, device: unknown, oldEndpoint: unknown): Promise<boolean> {
  try {
    return await repairDevice(note, device, oldEndpoint);
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof PushError)) console.error("Automatic re-sign-up failed:", (error as Error).message);
    return false;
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
    const choices = await saveChoices(changes);
    refresh();
    return { choices, error: null };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ChoicesError) return { error: error.message };
    console.error("Couldn't save notification choices", error);
    return { error: "Couldn't save that change. Check your connection and try again." };
  }
}

async function attempt(
  verb: string,
  work: () => Promise<void>,
  { refreshAfter = false } = {},
): Promise<{ error: string | null }> {
  try {
    await work();
    if (refreshAfter) refresh();
    return { error: null };
  } catch (error) {
    // An expired login "throws" a redirect to /login: let Next.js carry it out.
    unstable_rethrow(error);
    if (error instanceof PushError) return { error: error.message };
    console.error(`Couldn't ${verb}`, error);
    return { error: `Couldn't ${verb}. Check your connection and try again.` };
  }
}
