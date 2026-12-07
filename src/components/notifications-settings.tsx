"use client";

import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { checkDevice, sendTestNotification, turnOffDevice, turnOnDevice } from "@/app/push-actions";
import { checkThisDeviceNow } from "./keep-notifications-working";
import { NotificationChoicesPanel, Switch, type NotificationChoicesState } from "./notification-choices-panel";
import { base64UrlToBytes, forgetWanted, readNote, rememberWanted } from "./push-note";
import type { SettingsLoad } from "@/app/settings-actions";

// Settings → Notifications. Settings shows one row with what this device is
// doing ("On", "Off"…); tapping it opens this screen inside the same sheet,
// like Categories. The screen has two cards:
//   - THIS DEVICE: one switch, "Notifications on this device", turns them on
//     or off for this device only (your iPhone and your computer are turned
//     on separately), and a small link sends a test one;
//   - ON ALL YOUR DEVICES: your choices (NotificationChoicesPanel), which
//     belong to your account.
//
// iPhone rules this follows:
//   - notifications only work in the app added to the Home Screen, not in a
//     Safari tab, so Safari gets "add it to your Home Screen first";
//   - the "Allow notifications?" question may only appear right after a tap,
//     so it's asked inside the tap on the switch, never on its own;
//   - after "Don't Allow" the app can't ask again; only the iPhone's Settings
//     app can change it, so we say how.

type State =
  | "checking"
  | "add-to-home-screen" // iPhone/iPad, but in Safari rather than the installed app
  | "unsupported" // this browser can't do notifications at all
  | "blocked" // you said "Don't Allow" (or turned them off in the device's settings)
  | "off"
  | "on";

type Note = { text: string; isError: boolean };

// The short hint on the Settings row.
const ROW_HINT: Record<State, string> = {
  checking: "…",
  "add-to-home-screen": "Home Screen only",
  unsupported: "Not available",
  blocked: "Blocked",
  off: "Off",
  on: "On",
};

export type ThisDevice = ReturnType<typeof useThisDevice>;

// This device's state and what the switch and test link do. Lives in the
// Settings sheet, so the check starts when Settings opens (its row shows the
// answer) and stays while you move between Settings and Notifications.
export function useThisDevice(load: Promise<SettingsLoad>) {
  const [state, setState] = useState<State>("checking");
  const [note, setNote] = useState<Note | null>(null);
  const [busy, startBusy] = useTransition();
  // While the switch is turning on or off: where it's heading. It shows
  // there, dimmed, and can't be flipped again until it's done.
  const [heading, setHeading] = useState<"on" | "off" | null>(null);
  const [iPhone, setIPhone] = useState(false);
  // Ready before any tap, so a tap can go straight to the "Allow?" question.
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    let current = true;
    findState(load).then(({ state, apple, worker }) => {
      if (!current) return;
      registration.current = worker;
      setIPhone(apple);
      setState(state);
    });
    return () => {
      current = false;
    };
  }, [load]);

  function turnOn() {
    setNote(null);
    setHeading("on");
    startBusy(async () => {
      const worker = registration.current;
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!worker || !key) {
        setNote({ text: "Notifications aren't set up on the server yet.", isError: true });
        setHeading(null);
        return;
      }
      try {
        // First thing in the tap, as iPhone requires.
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setState(permission === "denied" ? "blocked" : "off");
          return;
        }
        // Always a fresh address: if someone else used notifications in this
        // browser before, their old address stops working instead of carrying on.
        const old = await worker.pushManager.getSubscription();
        if (old) await old.unsubscribe();
        const subscription = await worker.pushManager.subscribe({
          userVisibleOnly: true, // every push shows a notification (required by browsers)
          applicationServerKey: base64UrlToBytes(key),
        });
        const { error, account } = await turnOnDevice(subscription.toJSON());
        if (error) {
          await subscription.unsubscribe().catch(() => {});
          setNote({ text: error, isError: true });
          return;
        }
        if (account) rememberWanted(account, subscription.endpoint);
        setState("on");
      } catch (error) {
        console.error("Turning on notifications failed:", error);
        setNote({ text: "Couldn't turn on notifications. Try again in a moment.", isError: true });
      } finally {
        setHeading(null); // the switch shows where it really ended up
      }
    });
  }

  function turnOff() {
    setNote(null);
    setHeading("off");
    startBusy(async () => {
      try {
        const subscription = await registration.current?.pushManager.getSubscription();
        if (subscription) {
          const { error } = await turnOffDevice(subscription.endpoint);
          if (error) {
            setNote({ text: error, isError: true });
            return;
          }
          await subscription.unsubscribe().catch(() => {});
        }
        forgetWanted(); // turned off on purpose: never sign up again by itself
        setState("off");
      } catch (error) {
        console.error("Turning off notifications failed:", error);
        setNote({ text: "Couldn't turn off notifications. Try again in a moment.", isError: true });
      } finally {
        setHeading(null);
      }
    });
  }

  function sendTest() {
    setNote(null);
    startBusy(async () => {
      const subscription = await registration.current?.pushManager.getSubscription();
      if (!subscription) {
        setState("off");
        setNote({ text: "Notifications aren't on for this device. Switch them on first.", isError: true });
        return;
      }
      const { error } = await sendTestNotification(subscription.endpoint);
      if (error) {
        // The server forgot an expired address, so this device shows as off.
        if (/expired|Switch them on/.test(error)) setState("off");
        setNote({ text: error, isError: true });
        return;
      }
      setNote({ text: "Sent. It should appear in a few seconds.", isError: false });
    });
  }

  return { state, note, busy, heading, iPhone, turnOn, turnOff, sendTest, clearNote: () => setNote(null) };
}

// The row in Settings. `focusOnMount`: coming back from Notifications, so the
// keyboard focus lands back on this row instead of being lost.
export function NotificationsRow({
  device,
  onOpen,
  focusOnMount,
}: {
  device: ThisDevice;
  onOpen: () => void;
  focusOnMount: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);

  const hint = ROW_HINT[device.state];
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      className="mt-3.5 flex w-full items-center gap-2 rounded-[14px] border border-line bg-surface p-4 text-left first:mt-0"
    >
      <span className="flex-1 font-bold">Notifications</span>
      <span className="text-muted" aria-label={device.state === "checking" ? "checking" : hint}>
        {hint}
      </span>
      <span aria-hidden className="text-[1.2rem] leading-none text-muted">
        ›
      </span>
    </button>
  );
}

const cardHeading = "font-mono text-[0.74rem] font-medium tracking-[0.08em] text-muted uppercase";

// The full screen: a header with the way back (it stays put), then
// (scrolling) the two cards.
export function NotificationsScreen({
  device,
  prefs,
  onBack,
  onClose,
  scrollRef,
}: {
  device: ThisDevice;
  prefs: NotificationChoicesState;
  onBack: () => void;
  onClose: () => void; // shuts the whole Settings sheet, back to the tab you came from
  scrollRef: RefObject<HTMLDivElement | null>; // what scrolls (for swipe down to close)
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
  }, []);
  const { state, note, busy, heading, iPhone, turnOn, turnOff, sendTest } = device;

  return (
    <>
      {/* The header is the handle: swiping down from it closes the sheet. */}
      <div data-sheet-handle className="flex-none px-[max(1rem,env(safe-area-inset-left,0px))] pt-2.5 pb-2">
        <div className="mx-auto mb-2.5 h-1 w-10 rounded bg-line computer:invisible" aria-hidden />
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <button
            ref={backRef}
            type="button"
            onClick={onBack}
            className="justify-self-start py-1.5 pr-3 font-bold text-accent"
          >
            ‹ Settings
          </button>
          <h2 id="settings-title" className="font-display text-[1.2rem] font-bold">
            Notifications
          </h2>
          <button type="button" onClick={onClose} className="justify-self-end p-1.5 text-muted">
            Close
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[max(1rem,env(safe-area-inset-left,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      >
        <section aria-labelledby="this-device-heading" className="rounded-[14px] border border-line bg-surface p-4">
          <h3 id="this-device-heading" className={cardHeading}>
            This device
          </h3>

          {state === "checking" && <p className="mt-1.5 text-[0.95rem] text-muted">Checking this device…</p>}

          {state === "add-to-home-screen" && (
            <p className="mt-1.5 text-[0.95rem]">
              On iPhone, notifications only work in the app on your Home Screen. In Safari, tap Share, then{" "}
              <b>Add to Home Screen</b>, and open the app from there.
            </p>
          )}

          {state === "unsupported" && (
            <p className="mt-1.5 text-[0.95rem]">This browser can&apos;t show notifications.</p>
          )}

          {state === "blocked" && (
            <p className="mt-1.5 text-[0.95rem]">
              Notifications are blocked for this app.{" "}
              {iPhone ? (
                <>
                  To allow them, open the iPhone&apos;s <b>Settings</b> app, tap <b>Notifications</b>, then{" "}
                  <b>Donely</b>, and switch on <b>Allow Notifications</b>.
                </>
              ) : (
                <>
                  To allow them, click the icon at the left of the web address, set <b>Notifications</b> to{" "}
                  <b>Allow</b>, then reload the page.
                </>
              )}
            </p>
          )}

          {(state === "on" || state === "off") && (
            <>
              {/* Same switch as Daily summary: the app's green when on. Flipping it
                  on asks iPhone's "Allow notifications?" inside the tap. */}
              <Switch
                label="Notifications on this device"
                checked={heading ? heading === "on" : state === "on"}
                onChange={(on) => (on ? turnOn() : turnOff())}
                busy={busy}
              >
                {heading === "on"
                  ? "Turning on…"
                  : heading === "off"
                    ? "Turning off…"
                    : state === "on"
                      ? "Reminders and your daily summary come to this device."
                      : "Turn on to get reminders and your daily summary here."}
              </Switch>
              {state === "on" && !heading && (
                <button
                  type="button"
                  onClick={sendTest}
                  disabled={busy}
                  className="mt-2.5 text-[0.9rem] font-bold text-accent underline underline-offset-[3px] disabled:opacity-50"
                >
                  Send test notification
                </button>
              )}
            </>
          )}

          {/* aria-live: screen readers announce the message when it appears. */}
          <div role="status" aria-live="polite">
            {note && <p className={`mt-2 text-[0.9rem] ${note.isError ? "text-high" : "text-muted"}`}>{note.text}</p>}
          </div>
        </section>

        <section
          aria-labelledby="all-devices-heading"
          className="mt-3.5 rounded-[14px] border border-line bg-surface p-4"
        >
          <h3 id="all-devices-heading" className={cardHeading}>
            On all your devices
          </h3>
          <NotificationChoicesPanel prefs={prefs} />
        </section>
      </div>
    </>
  );
}


// Works out what this device can do and whether it's turned on. Whether
// the server still has this device comes from the one Settings request
// (settings-load.ts), not a request of its own.
async function findState(
  load: Promise<SettingsLoad>,
): Promise<{ state: State; apple: boolean; worker: ServiceWorkerRegistration | null }> {
  const apple = isAppleTouchDevice();
  const installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!canPush) return { state: apple && !installed ? "add-to-home-screen" : "unsupported", apple, worker: null };

  try {
    // The service worker is normally already installed by ServiceWorkerSetup.
    const worker =
      (await navigator.serviceWorker.getRegistration("/")) ??
      (await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }));
    if (Notification.permission === "denied") return { state: "blocked", apple, worker };
    if (Notification.permission !== "granted") return { state: "off", apple, worker };
    const subscription = await worker.pushManager.getSubscription();
    // The browser still has an address; check the server still has it too
    // (e.g. "Sign out of all devices" removes them all). No address = off.
    const device = subscription ? (await load).device : null;
    const saved = subscription ? (device?.saved ?? null) : false;
    if (saved !== false) {
      if (saved && device?.account && subscription) noteAddress(device.account, subscription.endpoint);
      return { state: "on", apple, worker }; // null = couldn't check: keep "on"
    }
    // It looks off. Turned off on purpose (no note): that's the answer.
    if (readNote() === null) return { state: "off", apple, worker };
    // But this device wants notifications, so the background check may be
    // repairing the sign-up right now ("Off for a moment" fix): wait for it
    // (Settings shows "Checking this device…", no buttons), then look again.
    // At most 10 seconds, so it never stays on "Checking…".
    const again = await withinMs(lookAgain(worker), 10_000);
    return { state: again ?? "off", apple, worker };
  } catch (error) {
    console.error("Couldn't check notifications:", error);
    return { state: "unsupported", apple, worker: null };
  }
}

// After the background check: does this device have a sign-up the server
// has? null = something went wrong (the caller then shows "off").
async function lookAgain(worker: ServiceWorkerRegistration): Promise<State | null> {
  try {
    await checkThisDeviceNow();
    const subscription = await worker.pushManager.getSubscription();
    if (!subscription) return "off";
    const { saved, account } = await checkDevice(subscription.endpoint);
    if (saved && account) noteAddress(account, subscription.endpoint);
    return saved === false ? "off" : "on"; // null = couldn't check (offline): keep "on", as before
  } catch {
    return null;
  }
}

// On, and no note yet (turned on before notes existed), or the note has an
// older address for this account: write it now.
function noteAddress(account: string, endpoint: string): void {
  const note = readNote();
  if (note === null || (note.account === account && note.endpoint !== endpoint)) rememberWanted(account, endpoint);
}

// The answer, or null if it takes longer than `ms`.
function withinMs<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([work, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

// iPhone, iPod, and iPads (which say they're a Mac but have a touch screen).
function isAppleTouchDevice(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

// Used when signing out: this device stops getting the account's
// notifications, so the next person to use it doesn't see them, and its note
// is deleted so it never signs up again by itself. Gives up after 3 seconds
// so signing out is never stuck on it.
export async function turnOffNotificationsHere(): Promise<void> {
  forgetWanted();
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const work = (async () => {
    const worker = await navigator.serviceWorker.getRegistration("/");
    const subscription = await worker?.pushManager.getSubscription();
    if (!subscription) return;
    await turnOffDevice(subscription.endpoint).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  })();
  await Promise.race([work.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))]);
}
