"use client";

import { useEffect } from "react";
import { checkMyDevice, signUpDeviceAgain } from "@/app/push-actions";
import { base64UrlToBytes, readNote, rememberWanted } from "./push-note";

// Automatic re-sign-up (sub-step 3). Each time the app opens or comes back to
// the front, this device quietly checks its notification sign-up, and if it
// was dropped (the iPhone lost it, "Sign out of all devices" on another
// device removed it, a dead one was forgotten by the server), signs up again
// and saves it. Nothing pops up and nothing on screen changes.
//
// It does nothing at all unless ALL of these hold:
//   - this browser can do notifications, and they're ALLOWED for the app
//     (it never asks: after "Don't Allow" or switching them off in the
//     phone's settings, it leaves the device alone);
//   - the device's note says this account wants them here (push-note.ts):
//     turning them off in Settings or signing out deletes the note;
//   - the server agrees: same account, and a sign-in Supabase says is still
//     live (src/lib/push.ts).
//
// How often: the device's own checks are free and run every time. The server
// is asked when the app opens and then at most every 15 minutes while it's
// open, or straight away when the browser has no sign-up at all. Only one
// check runs at a time, so opening the app and it coming to the front can't
// start two (no double sign-ups).
const RECHECK_AFTER_MS = 15 * 60 * 1000;
// Pages where nobody is signed in yet: nothing to check.
const SIGNED_OUT_PAGES = /^\/(login|signup|oauth)(\/|$)/;

let running = false;
let lastFineAt = 0; // in memory only: fully closing the app starts afresh

export function KeepNotificationsWorking() {
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void checkThisDevice();
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  return null;
}

async function checkThisDevice(): Promise<void> {
  if (running || SIGNED_OUT_PAGES.test(window.location.pathname)) return;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return; // never asks
  const note = readNote();
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!note || !key) return;

  running = true;
  try {
    const worker = await navigator.serviceWorker.getRegistration("/");
    if (!worker) return;
    const current = await worker.pushManager.getSubscription();
    if (current && Date.now() - lastFineAt < RECHECK_AFTER_MS) return;

    const health = await checkMyDevice(note.account, current?.endpoint ?? null);
    if (health === "fine") {
      lastFineAt = Date.now();
      if (current && note.endpoint !== current.endpoint) rememberWanted(note.account, current.endpoint);
      return;
    }
    if (health !== "repair") return; // "stop": leave this device alone

    // The old address to forget on the server: the browser's, or the one the
    // note last saved (when the browser has lost its sign-up).
    const old = current?.endpoint ?? note.endpoint;

    // 1. The browser still has a sign-up the server lost (e.g. "Sign out of
    //    all devices" removed it): save it again as it is. Unless it was
    //    already saved again once and lost again: then it's dead, go to 2.
    if (current && note.resaved !== current.endpoint) {
      if (await signUpDeviceAgain(note.account, current.toJSON(), old)) {
        rememberWanted(note.account, current.endpoint, current.endpoint);
        lastFineAt = Date.now();
      }
      return;
    }

    // 2. A brand-new sign-up, without a tap (notifications are already allowed).
    if (current) await current.unsubscribe();
    let fresh: PushSubscription;
    try {
      fresh = await worker.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(key),
      });
    } catch (error) {
      // E.g. the browser wants a tap for this. Settings will show "Off on this
      // device" with its Turn on button.
      console.warn("Couldn't sign up for notifications again by itself:", error);
      return;
    }
    if (await signUpDeviceAgain(note.account, fresh.toJSON(), old)) {
      rememberWanted(note.account, fresh.endpoint);
      lastFineAt = Date.now();
    } else {
      await fresh.unsubscribe().catch(() => {}); // not saved: don't leave it behind
    }
  } catch (error) {
    console.warn("Checking this device's notification sign-up failed:", error);
  } finally {
    running = false;
  }
}
