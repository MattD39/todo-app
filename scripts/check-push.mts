// Checks the notification rules that need no database (Phase 9).
//
// Run with: npm run check:push
//
// Free and quick: no Claude, no database, nothing is sent. Checks:
//   - src/lib/push-address.ts: the server only ever sends to the real push
//     services (Apple, Google, Microsoft, Mozilla) over https, so nobody can
//     make it send web requests to any other address; device keys look right.
//   - src/lib/notification-choices.ts: only valid choices are saved, and
//     quiet hours (including ones that run past midnight) cover the right times.
//   - src/lib/clock.ts: the time wheel (hour 1–12, minutes in 5s, AM/PM) turns
//     into the right saved time and back (12 AM is 00:00, 12 PM is noon).
// Exits with an error if any check fails.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": path.join(root, "src") + path.sep } });
const { cleanDevice, isPushAddress } = await jiti.import<typeof import("../src/lib/push-address.ts")>(
  path.join(root, "src/lib/push-address.ts"),
);
const { DEFAULT_CHOICES, SUMMARY_TIMES, cleanChanges, isQuietTime, mergeChoices } = await jiti.import<
  typeof import("../src/lib/notification-choices.ts")
>(path.join(root, "src/lib/notification-choices.ts"));
const { WHEEL_HOURS, WHEEL_MINUTES, formatClock, fromWheel, toWheel } = await jiti.import<
  typeof import("../src/lib/clock.ts")
>(path.join(root, "src/lib/clock.ts"));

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

// 4. Your choices: the starting values agreed with the user.
check(
  "starting choices: summary on at 9:00, reminders on, 15 min, names hidden, quiet hours off",
  DEFAULT_CHOICES.morningSummary &&
    DEFAULT_CHOICES.summaryTime === "09:00" &&
    DEFAULT_CHOICES.reminders &&
    DEFAULT_CHOICES.reminderMinutes === 15 &&
    !DEFAULT_CHOICES.showTaskNames &&
    !DEFAULT_CHOICES.quietHours,
);

// 5. Only valid changes are accepted.
function refusesChange(input: unknown) {
  try {
    cleanChanges(input);
    return false;
  } catch {
    return true;
  }
}
check("accepts switching the summary off", JSON.stringify(cleanChanges({ morningSummary: false })) === '{"morningSummary":false}');
check("accepts each reminder time (5, 15, 30, 60)", [5, 15, 30, 60].every((m) => !refusesChange({ reminderMinutes: m })));
check("refuses another reminder time (10)", refusesChange({ reminderMinutes: 10 }));
check("refuses a reminder time sent as text", refusesChange({ reminderMinutes: "15" }));
check("refuses an on/off sent as text", refusesChange({ reminders: "true" }));
check("refuses an unknown choice (e.g. a different owner)", refusesChange({ userId: "someone-else" }));
check("refuses an impossible time (24:00)", refusesChange({ quietStart: "24:00" }));
check("refuses a time missing its leading zero (7:00)", refusesChange({ quietEnd: "7:00" }));
check("refuses a list instead of changes", refusesChange([{ reminders: false }]));
check("accepts a valid quiet time", !refusesChange({ quietStart: "23:30" }));
check("accepts summary times on 5-minute steps (08:00, 08:05, 23:55)", ["08:00", "08:05", "23:55"].every((t) => !refusesChange({ summaryTime: t })));
check("refuses a summary time between steps (08:03)", refusesChange({ summaryTime: "08:03" }));
check("refuses impossible summary times (08:60, 24:00, 8:00)", ["08:60", "24:00", "8:00"].every((t) => refusesChange({ summaryTime: t })));
check("the summary time list is every 5 minutes, 288 times, 00:00 to 23:55", SUMMARY_TIMES.length === 288 && SUMMARY_TIMES[0] === "00:00" && SUMMARY_TIMES[1] === "00:05" && SUMMARY_TIMES[287] === "23:55");
check("every time in the list is accepted", SUMMARY_TIMES.every((t) => !refusesChange({ summaryTime: t })));
check("refuses quiet times between steps (23:44, 11:58)", refusesChange({ quietStart: "23:44" }) && refusesChange({ quietEnd: "11:58" }));
check("accepts quiet times on steps (23:45, 07:00)", !refusesChange({ quietStart: "23:45", quietEnd: "07:00" }));

// 7. The time wheel (hour 1–12, minutes in 5s, AM/PM) and the saved time.
check("wheel: 12 AM is 00:00", fromWheel({ hour: 12, minute: 0, pm: false }) === "00:00");
check("wheel: 12 PM is 12:00 (noon)", fromWheel({ hour: 12, minute: 0, pm: true }) === "12:00");
check("wheel: 8:05 PM is 20:05", fromWheel({ hour: 8, minute: 5, pm: true }) === "20:05");
check("wheel: 11:55 PM is 23:55", fromWheel({ hour: 11, minute: 55, pm: true }) === "23:55");
check(
  "wheel: 00:00, 12:00, 20:05 and 23:45 open on the right hour, minutes and AM/PM",
  JSON.stringify([toWheel("00:00"), toWheel("12:00"), toWheel("20:05"), toWheel("23:45")]) ===
    JSON.stringify([
      { hour: 12, minute: 0, pm: false },
      { hour: 12, minute: 0, pm: true },
      { hour: 8, minute: 5, pm: true },
      { hour: 11, minute: 45, pm: true },
    ]),
);
{
  // Every one of the 288 wheel positions saves a valid time, and opens again on itself.
  let allGood = true;
  const seen = new Set<string>();
  for (const hour of WHEEL_HOURS)
    for (const minute of WHEEL_MINUTES)
      for (const pm of [false, true]) {
        const time = fromWheel({ hour, minute, pm });
        const back = toWheel(time);
        if (refusesChange({ summaryTime: time }) || back.hour !== hour || back.minute !== minute || back.pm !== pm) allGood = false;
        seen.add(time);
      }
  check("wheel: all 288 positions save a valid time and open again on themselves", allGood && seen.size === 288);
}
check("wheel: times show as 12-hour clock (00:00 → 12:00 AM, 13:30 → 1:30 PM)", formatClock("00:00") === "12:00 AM" && formatClock("13:30") === "1:30 PM" && formatClock("12:00") === "12:00 PM");
function refusesMerge(changes: object) {
  try {
    mergeChoices(DEFAULT_CHOICES, changes);
    return false;
  } catch {
    return true;
  }
}
check("refuses quiet hours that start and end at the same time", refusesMerge({ quietStart: "07:00" }));
check("merging keeps the other choices", mergeChoices(DEFAULT_CHOICES, { reminders: false }).reminderMinutes === 15);

// 6. Quiet hours.
const overnight = { ...DEFAULT_CHOICES, quietHours: true, quietStart: "22:00", quietEnd: "07:00" };
const daytime = { ...DEFAULT_CHOICES, quietHours: true, quietStart: "13:00", quietEnd: "14:30" };
check("overnight 22:00–07:00: quiet at 22:00, 23:59, 00:00 and 06:59", ["22:00", "23:59", "00:00", "06:59"].every((t) => isQuietTime(overnight, t)));
check("overnight 22:00–07:00: not quiet at 07:00, 09:00 or 21:59", ["07:00", "09:00", "21:59"].every((t) => !isQuietTime(overnight, t)));
check("daytime 13:00–14:30: quiet at 13:00 and 14:29, not 12:59 or 14:30", isQuietTime(daytime, "13:00") && isQuietTime(daytime, "14:29") && !isQuietTime(daytime, "12:59") && !isQuietTime(daytime, "14:30"));
check("quiet hours switched off: never quiet", !isQuietTime({ ...overnight, quietHours: false }, "23:00"));

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
if (failures) process.exit(1);
