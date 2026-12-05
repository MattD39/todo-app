import "server-only";
import webpush, { WebPushError } from "web-push";
import { getCurrentUser, getSignedInUser } from "./auth";
import { runAsUser } from "./db";
import { PushError, cleanDevice, isPushAddress } from "./push-address";
import { createSupabaseServerClient } from "./supabase/server";

export { PushError };

// ─────────────────────────────────────────────────────────────────────────────
// Push notifications (Phase 9): the devices that turned them on, and sending.
//
// How it works, in short: when you switch on "Notifications on this device", your browser
// asks its push service (Apple's on iPhone) for a private delivery address for
// this one device, plus two keys. We keep those in the PushDevice table. To
// notify you, the server scrambles the message with the device's keys (so the
// push service can't read it), signs it with this app's own key pair (VAPID,
// so nobody else can send to your device), and hands it to that address.
//
// Same rules as tasks.ts: everything runs as the signed-in user through
// runAsUser, so the database only ever shows that user's own devices.
// ─────────────────────────────────────────────────────────────────────────────

// More than anyone needs (phone, computer, a tablet, a few browsers). When a
// new one is added past this, the oldest is dropped.
const MAX_DEVICES = 10;

// Saves this device for the signed-in user. Turning on again on the same
// device replaces its old row. Returns the account's id, for the device's
// note (src/components/push-note.ts).
export async function saveDevice(input: unknown): Promise<string> {
  const device = cleanDevice(input);
  const user = await getCurrentUser();
  await storeDevice(user.id, device);
  return user.id;
}

// Writes one device's row, in one go: removes any old row for the same
// address (and for `replaces`, this device's previous address, if given),
// drops the oldest past MAX_DEVICES, then adds the new row.
async function storeDevice(
  userId: string,
  device: ReturnType<typeof cleanDevice>,
  replaces: string | null = null,
): Promise<void> {
  await runAsUser(userId, async (tx) => {
    const user = { id: userId };
    const old = replaces && replaces !== device.endpoint ? [device.endpoint, replaces] : [device.endpoint];
    await tx.pushDevice.deleteMany({ where: { userId: user.id, endpoint: { in: old } } });
    const existing = await tx.pushDevice.findMany({
      where: { userId: user.id },
      select: { id: true },
      orderBy: { createdAt: "desc" },
    });
    const tooMany = existing.slice(MAX_DEVICES - 1).map((row) => row.id);
    if (tooMany.length) await tx.pushDevice.deleteMany({ where: { userId: user.id, id: { in: tooMany } } });
    // Written by hand, like the bin in tasks.ts: app_user may only fill in
    // these five columns (the database clock sets createdAt), and Prisma's own
    // create also sends createdAt, which the database refuses.
    await tx.$executeRaw`
      INSERT INTO "PushDevice" ("id", "userId", "endpoint", "p256dh", "auth")
      VALUES (gen_random_uuid(), ${user.id}::uuid, ${device.endpoint}, ${device.keys.p256dh}, ${device.keys.auth})`;
  });
}

// ── Automatic re-sign-up (sub-step 2) ──────────────────────────────────────
// When the app opens, a device whose note (src/components/push-note.ts) says
// "this account wants notifications here" asks whether its sign-up is still
// saved, and if not, sends a new one. Both questions answer "stop" unless:
//   - someone is signed in (a background check must never send anyone to
//     the sign-in page, so this doesn't redirect);
//   - the note is for that same account (another person signed in on this
//     device never gets the previous person's notifications);
//   - Supabase confirms this sign-in hasn't been ended. After "Sign out of
//     all devices" a lost phone's sign-in keeps working for up to an hour;
//     this check refuses it at once, so it can't sign itself up again.

// "fine" = saved, nothing to do; "repair" = not saved, send a new sign-up;
// "stop" = leave this device alone.
export type DeviceHealth = "fine" | "repair" | "stop";

export async function checkDeviceHealth(note: unknown, endpoint: unknown): Promise<DeviceHealth> {
  const userId = await liveAccountMatching(note);
  if (!userId) return "stop";
  if (!isPushAddress(endpoint)) return "repair";
  const row = await runAsUser(userId, (tx) =>
    tx.pushDevice.findFirst({ where: { userId, endpoint }, select: { id: true } }),
  );
  return row ? "fine" : "repair";
}

// Saves the device's new sign-up and forgets its old address (if any) in one
// go, so the device never has two rows (= two of each notification).
// Returns false when it's a "stop" (nothing saved).
export async function repairDevice(note: unknown, input: unknown, oldEndpoint: unknown): Promise<boolean> {
  const device = cleanDevice(input);
  const userId = await liveAccountMatching(note);
  if (!userId) return false;
  await storeDevice(userId, device, isPushAddress(oldEndpoint) ? oldEndpoint : null);
  return true;
}

// The signed-in account's id, when the note is for it and Supabase confirms
// the sign-in is still live; otherwise null.
async function liveAccountMatching(note: unknown): Promise<string | null> {
  const user = await getSignedInUser();
  if (!user || typeof note !== "string" || note !== user.id) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser(); // asks Supabase, not just the cookie
  return !error && data.user?.id === user.id ? user.id : null;
}

// Is this device (by its address) turned on for the signed-in user? When it
// is, also says which account (for the device's note).
export async function isDeviceSaved(endpoint: unknown): Promise<{ saved: boolean; account: string | null }> {
  if (!isPushAddress(endpoint)) return { saved: false, account: null };
  const user = await getCurrentUser();
  const row = await runAsUser(user.id, (tx) =>
    tx.pushDevice.findFirst({ where: { userId: user.id, endpoint }, select: { id: true } }),
  );
  return row ? { saved: true, account: user.id } : { saved: false, account: null };
}

// Switching off: forgets this one device.
export async function removeDevice(endpoint: unknown): Promise<void> {
  if (!isPushAddress(endpoint)) return;
  const user = await getCurrentUser();
  await runAsUser(user.id, (tx) => tx.pushDevice.deleteMany({ where: { userId: user.id, endpoint } }));
}

// "Sign out of all devices": no device keeps getting your notifications.
export async function removeAllDevices(userId: string): Promise<void> {
  await runAsUser(userId, (tx) => tx.pushDevice.deleteMany({ where: { userId } }));
}

// The "Send test notification" button: sends one to this device only.
export async function sendTestTo(endpoint: unknown): Promise<void> {
  if (!isPushAddress(endpoint)) throw new PushError("Notifications aren't on for this device. Switch them on first.");
  const user = await getCurrentUser();
  const device = await runAsUser(user.id, (tx) =>
    tx.pushDevice.findFirst({ where: { userId: user.id, endpoint }, select: { endpoint: true, p256dh: true, auth: true } }),
  );
  if (!device) throw new PushError("Notifications aren't on for this device. Switch them on first.");

  const result = await deliver(device, {
    title: "Test notification",
    body: "Notifications are working on this device.",
    url: "/",
  });
  if (result === "gone") {
    await runAsUser(user.id, (tx) => tx.pushDevice.deleteMany({ where: { userId: user.id, endpoint } }));
    throw new PushError("This device's notification sign-up has expired. Switch them on to set it up again.");
  }
}

// What a notification says. `url` is the screen it opens when tapped.
export type PushMessage = { title: string; body: string; url: string };

// Hands one message to one device's push service.
// "sent" = the push service accepted it (it then reaches the device when it's
// online); "gone" = the push service says this address no longer works (app
// removed, notifications switched off), so the caller should forget it.
// Anything else throws PushError.
async function deliver(
  device: { endpoint: string; p256dh: string; auth: string },
  message: PushMessage,
): Promise<"sent" | "gone"> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    console.error("Push keys missing: set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY");
    throw new PushError("Notifications aren't set up on the server yet.");
  }
  try {
    await webpush.sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        vapidDetails: { subject: vapidSubject(), publicKey, privateKey },
        TTL: 60 * 60, // if the device is offline, keep trying for up to an hour
        urgency: "high",
      },
    );
    return "sent";
  } catch (error) {
    if (error instanceof WebPushError) {
      // 404/410: address is gone. 403: it was made with a different app key
      // (e.g. the keys were replaced), so it can never work again either.
      if (error.statusCode === 404 || error.statusCode === 410 || error.statusCode === 403) return "gone";
      console.error("Push service refused the notification:", error.statusCode);
    } else {
      console.error("Couldn't reach the push service:", (error as Error).message);
    }
    throw new PushError("Couldn't send the notification. Check your connection and try again.");
  }
}

// Push services want a way to reach whoever runs the app if it misbehaves:
// a web address or an email. We use the app's own public address rather than
// anyone's email. (Apple refuses "localhost", so it's the live site's address
// even when testing on the computer.)
function vapidSubject(): string {
  return process.env.VAPID_SUBJECT || "https://mattd-tasks.vercel.app";
}

// For the server's notification check (src/lib/push-run.ts): one message to
// one device. "failed" = a problem that may pass (the push service busy, no
// connection), so the check can try again later; "gone" = forget the device.
export type SendResult = "sent" | "gone" | "failed";
export async function sendToDevice(
  device: { endpoint: string; p256dh: string; auth: string },
  message: PushMessage,
): Promise<SendResult> {
  try {
    return await deliver(device, message);
  } catch {
    return "failed"; // already logged by deliver(), without any message text
  }
}
