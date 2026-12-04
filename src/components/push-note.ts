// This device's note: "this account wants notifications here" (automatic
// re-sign-up, sub-step 1). It's how the app tells a device that DROPPED its
// notification sign-up (fix it quietly) apart from one where you turned them
// OFF on purpose (leave it alone):
//   - Turn on (Settings) writes it, with the account that turned them on;
//   - Turn off, Sign out and Sign out of all devices (on this device) delete it;
//   - a device that's on but has no note yet gets one when Settings checks it.
// No note, or a note for a different account, means: never sign up again by
// itself. Kept only on this device (localStorage), so clearing the site's data
// or reinstalling the app deletes it too (and then nothing happens by itself).
//
// It also remembers (sub-step 3):
//   - endpoint: the sign-up address last saved for this device, so a repair
//     can remove that old row even when the browser has already lost it;
//   - resaved: an address the background check saved again as it was. If
//     the server loses that same address again, it's dead, so the next
//     repair makes a brand-new sign-up instead of re-saving it forever.

const KEY = "notifications-wanted";

export type DeviceNote = { account: string; endpoint: string | null; resaved: string | null };

export function rememberWanted(account: string, endpoint: string | null = null, resaved: string | null = null): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ account, endpoint, resaved }));
  } catch {
    // Storage blocked or full: no note, so nothing is ever re-done by itself.
  }
}

export function forgetWanted(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}

// The whole note, or null when there's no (readable) note.
export function readNote(): DeviceNote | null {
  try {
    const note = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (typeof note?.account !== "string") return null;
    const text = (value: unknown) => (typeof value === "string" ? value : null);
    return { account: note.account, endpoint: text(note.endpoint), resaved: text(note.resaved) };
  } catch {
    return null;
  }
}

// The app's public key comes as base64url text; the browser wants raw bytes.
export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = (text + "=".repeat((4 - (text.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
