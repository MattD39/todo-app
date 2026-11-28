// Checking the notification details a browser sends (Phase 9). Kept apart
// from push.ts, with no server-only code, so npm run check:push can test it
// for free.

// The push services browsers use. The server sends a web request to the
// address a browser gives us, so we only accept these: otherwise someone could
// make our server call any address they like.
const PUSH_HOSTS = [
  ".push.apple.com", // iPhone, iPad, Safari on Mac (web.push.apple.com)
  "fcm.googleapis.com", // Chrome, and others built on it
  ".notify.windows.com", // Edge (e.g. wns2-par02p.notify.windows.com)
  ".push.services.mozilla.com", // Firefox (updates.push.services.mozilla.com)
];

// Thrown with a message that's safe to show to the user.
export class PushError extends Error {}

// What the browser hands us for a device (PushSubscription.toJSON()).
export type DeviceInput = { endpoint: string; keys: { p256dh: string; auth: string } };

// Checks what the browser sent. Throws PushError if it isn't a real push address.
export function cleanDevice(input: unknown): DeviceInput {
  const bad = new PushError("This device's notification details look wrong. Try turning notifications on again.");
  if (!input || typeof input !== "object") throw bad;
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (!isPushAddress(endpoint)) throw bad;
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (!isKey(p256dh, 200) || !isKey(auth, 100)) throw bad;
  return { endpoint, keys: { p256dh, auth } };
}

export function isPushAddress(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname;
  return PUSH_HOSTS.some((allowed) => (allowed.startsWith(".") ? host.endsWith(allowed) : host === allowed));
}

// The keys are short base64url strings (letters, digits, - and _).
function isKey(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && /^[A-Za-z0-9_-]+=*$/.test(value);
}
