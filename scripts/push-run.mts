// Runs the notification check now, instead of waiting for the timer
// (Phase 9, 9d). It opens the secret check page with the key from .env.local.
//
//   npm run push:run                   check now, on the app running on this computer (npm run dev)
//   npm run push:run -- --dry          only show what WOULD be sent; send and record nothing
//   npm run push:run -- --at 8:00      pretend it's 8:00 today (computer only; 24-hour, e.g. 14:45)
//   npm run push:run -- --live         check now on the live site (needs the same key in Vercel)
//
// Real runs send real notifications to every device with notifications on,
// including your iPhone: the computer and the live site share one database.

const args = process.argv.slice(2);
const live = args.includes("--live");
const dryRun = args.includes("--dry");
const atIndex = args.indexOf("--at");
const atText = atIndex >= 0 ? args[atIndex + 1] : undefined;

const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET is missing from .env.local.");
  process.exit(1);
}

let at: string | undefined;
if (atText !== undefined) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(atText ?? "");
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    console.error('Give --at a 24-hour time, e.g. --at 8:00 or --at 14:45');
    process.exit(1);
  }
  if (live) {
    console.error("--at only works on the computer (the live site always uses the real time).");
    process.exit(1);
  }
  const pretend = new Date(); // today, on this computer's clock
  pretend.setHours(Number(match[1]), Number(match[2]), 0, 0);
  at = pretend.toISOString();
}

const url = live ? "https://mattd-tasks.vercel.app/api/push/run" : "http://localhost:3000/api/push/run";
let response: Response;
try {
  response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ dryRun, ...(at ? { at } : {}) }),
  });
} catch {
  console.error(live ? "Couldn't reach the live site." : "Couldn't reach the app. Is npm run dev running?");
  process.exit(1);
}

const result = await response.json().catch(() => null);
if (!response.ok || !result) {
  const why =
    response.status === 401
      ? "the secret key didn't match (on the live site: is CRON_SECRET in Vercel, and redeployed?)"
      : response.status === 503
        ? "CRON_SECRET isn't set up on that server yet"
        : `error ${response.status}`;
  console.error(`The check page refused: ${why}.`);
  process.exit(1);
}

const when = new Date(result.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
console.log(`${dryRun ? "Dry run (nothing sent or recorded)" : "Check ran"} ${live ? "on the live site" : "on this computer"}, as at ${when}.`);
console.log(`  People with notifications on: ${result.people}`);
console.log(`  Due right now:                ${result.due}`);
if (!dryRun) {
  console.log(`  Sent:                         ${result.sent}`);
  console.log(`  Already sent before:          ${result.alreadySent}`);
  console.log(`  Will retry later:             ${result.retryLater}`);
  console.log(`  Devices removed (gone):       ${result.devicesRemoved}`);
}
if (Array.isArray(result.wouldSend)) {
  if (result.wouldSend.length === 0) console.log("  Would send: nothing");
  for (const n of result.wouldSend) {
    console.log(`  Would send to ${n.devices} device(s):  ${n.title}: ${n.body}`);
    if (n.url) console.log(`      tapping it opens: ${n.url}`);
  }
}
