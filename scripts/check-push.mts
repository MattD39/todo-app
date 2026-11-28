// Checks which notification addresses the server accepts (Phase 9).
//
// Run with: npm run check:push
//
// Free and quick: no Claude, no database, nothing is sent. Checks the rules in
// src/lib/push-address.ts: the server only ever sends to the real push services
// (Apple, Google, Microsoft, Mozilla) over https, so nobody can make it send
// web requests to any other address; and the device keys must look right.
// Exits with an error if any check fails.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": path.join(root, "src") + path.sep } });
const { cleanDevice, isPushAddress } = await jiti.import<typeof import("../src/lib/push-address.ts")>(
  path.join(root, "src/lib/push-address.ts"),
);

let failures = 0;
function check(name: string, ok: boolean) {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
}

// 1. Real push services are accepted.
for (const address of [
  "https://web.push.apple.com/QGxyz123",
  "https://fcm.googleapis.com/fcm/send/abc:def",
  "https://wns2-par02p.notify.windows.com/w/?token=abc",
  "https://updates.push.services.mozilla.com/wpush/v2/abc",
]) {
  check(`accepts ${new URL(address).hostname}`, isPushAddress(address));
}

// 2. Anything else is refused.
const refused: [string, unknown][] = [
  ["plain http", "http://web.push.apple.com/abc"],
  ["a look-alike name ending differently", "https://web.push.apple.com.evil.example/abc"],
  ["a look-alike name with no dot", "https://evilpush.apple.com.example/abc"],
  ["a name that only contains the service", "https://fcm.googleapis.com.evil.example/x"],
  ["the computer itself", "https://localhost/abc"],
  ["a private network address", "https://192.168.1.1/abc"],
  ["a different port", "https://web.push.apple.com:8443/abc"],
  ["a username in the address", "https://user@web.push.apple.com/abc"],
  ["not a web address", "javascript:alert(1)"],
  ["far too long", "https://web.push.apple.com/" + "a".repeat(1000)],
  ["not text", 12345],
];
for (const [name, address] of refused) check(`refuses ${name}`, !isPushAddress(address));

// 3. The whole device: address plus keys.
const good = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: "BNcR-abc_123", auth: "tBHI-abc" } };
function refuses(input: unknown) {
  try {
    cleanDevice(input);
    return false;
  } catch {
    return true;
  }
}
check("accepts a complete device", !refuses(good));
check("keeps only the address and keys", JSON.stringify(cleanDevice({ ...good, extra: "x" })) === JSON.stringify(good));
check("refuses missing keys", refuses({ endpoint: good.endpoint }));
check("refuses an empty key", refuses({ ...good, keys: { ...good.keys, auth: "" } }));
check("refuses a key with odd characters", refuses({ ...good, keys: { ...good.keys, p256dh: "abc<script>" } }));
check("refuses an over-long key", refuses({ ...good, keys: { ...good.keys, auth: "a".repeat(101) } }));
check("refuses nothing at all", refuses(null));

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
if (failures) process.exit(1);
