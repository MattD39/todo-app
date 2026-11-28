// Checks the server's notification check end to end (Phase 9, 9d): reading
// each person's data, deciding, recording, "sending", and cleaning up.
//
// Run with: npm run check:send
//
// Free: no Claude, and nothing is really sent: a pretend sender stands in for
// Apple/Google, so no notification reaches any device. Runs the real server
// code (src/lib/push-run.ts) with a pretend clock, for MADE-UP people (not
// you), with the database's privacy rules on. Checks:
//   - a reminder goes to every device of that person, and its label is recorded;
//   - a second check sends nothing; two checks at the same moment send once;
//   - a device the push service says is gone is removed;
//   - if every device fails for now, the label is removed so a later check retries;
//   - a dry run sends and records nothing;
//   - labels older than 3 days are cleared out;
//   - another person's devices and data are never touched;
//   - the who-has-notifications lookup finds people with or without a time zone.
// Only the made-up people's rows are created and deleted; your own data is
// never touched or shown. Exits with an error if any check fails.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import pg from "pg";
import type { SendResult } from "../src/lib/push.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, {
  alias: {
    "server-only": path.join(root, "scripts/server-only-stub.cjs"),
    "@/": path.join(root, "src") + path.sep,
  },
});
const { runPushCheck } = await jiti.import<typeof import("../src/lib/push-run.ts")>(path.join(root, "src/lib/push-run.ts"));
const { listPushRecipients } = await jiti.import<typeof import("../src/lib/db.ts")>(path.join(root, "src/lib/db.ts"));
const { localToInstant } = await jiti.import<typeof import("../src/lib/notify-rules.ts")>(
  path.join(root, "src/lib/notify-rules.ts"),
);

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `\n      got: ${detail}` : ""}`);
}

const ALEX = "00000000-0000-4000-8000-0000000d0001"; // made up: nobody real
const SAM = "00000000-0000-4000-8000-0000000d0002"; // a second made-up person
const ZONE = "America/Halifax";
const DAY = "2026-12-01";
const ALEX_PHONE = "https://web.push.apple.com/check-send-alex-phone";
const ALEX_LAPTOP = "https://fcm.googleapis.com/fcm/send/check-send-alex-laptop";
const SAM_PHONE = "https://web.push.apple.com/check-send-sam-phone";

const owner = new pg.Client({ connectionString: process.env.DATABASE_URL });
await owner.connect();

async function cleanUp() {
  for (const table of ["Task", "PushDevice", "NotificationSettings", "SentNotification"]) {
    await owner.query(`DELETE FROM "${table}" WHERE "userId" = ANY($1::uuid[])`, [[ALEX, SAM]]);
  }
}
async function addTask(user: string, title: string, dueTime: string) {
  await owner.query(
    `INSERT INTO "Task" (id, "userId", title, "dueDate", "dueTime", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, now())`,
    [user, title, DAY, dueTime],
  );
}
async function addDevice(user: string, endpoint: string) {
  await owner.query(
    `INSERT INTO "PushDevice" (id, "userId", endpoint, p256dh, auth) VALUES (gen_random_uuid(), $1, $2, 'testkey', 'testauth')`,
    [user, endpoint],
  );
}
async function count(sql: string, params: unknown[]): Promise<number> {
  const { rows } = await owner.query(`SELECT count(*)::int AS n FROM (${sql}) q`, params);
  return rows[0].n;
}
const labels = (user: string) => count(`SELECT 1 FROM "SentNotification" WHERE "userId" = $1`, [user]);
const devicesOf = (user: string) => count(`SELECT 1 FROM "PushDevice" WHERE "userId" = $1`, [user]);

// A pretend sender: remembers every call; answers "sent" unless told otherwise.
type Call = { endpoint: string; body: string };
const everyCall: Call[] = []; // across all runs, for the "nobody else" checks
function pretendSender(answer: (endpoint: string) => SendResult = () => "sent") {
  const calls: Call[] = [];
  const send = async (device: { endpoint: string }, message: { body: string }) => {
    calls.push({ endpoint: device.endpoint, body: message.body });
    everyCall.push({ endpoint: device.endpoint, body: message.body });
    return answer(device.endpoint);
  };
  return { calls, send };
}
const at = (time: string) => localToInstant(DAY, time, ZONE);
const alex = [{ userId: ALEX, timeZone: ZONE }];

try {
  await cleanUp();
  await addDevice(ALEX, ALEX_PHONE);
  await addDevice(ALEX, ALEX_LAPTOP);
  await addDevice(SAM, SAM_PHONE);
  for (const [title, time] of [
    ["Team shift", "14:00"],
    ["Call the dentist", "15:00"],
    ["Pick up parcel", "16:00"],
    ["Evening class", "17:00"],
  ]) {
    await addTask(ALEX, title, time);
  }
  await addTask(SAM, "Sam's private task", "14:00");

  // 1. A reminder goes to every device, and is recorded.
  let sender = pretendSender();
  let result = await runPushCheck({ at: at("13:45"), send: sender.send, people: alex });
  check("at 1:45 PM: one reminder due (the 2:00 PM task)", result.due === 1 && result.sent === 1, JSON.stringify(result));
  check(
    "sent to both of Alex's devices",
    sender.calls.length === 2 && new Set(sender.calls.map((c) => c.endpoint)).size === 2,
    JSON.stringify(sender.calls),
  );
  check("with the starting wording (task name hidden)", sender.calls[0]?.body === "A task is due in 15 min.", sender.calls[0]?.body);
  check("its label is recorded", (await labels(ALEX)) === 1);

  // 2. Never twice.
  sender = pretendSender();
  result = await runPushCheck({ at: at("13:50"), send: sender.send, people: alex });
  check("a second check at 1:50 PM sends nothing", sender.calls.length === 0 && result.sent === 0, JSON.stringify(result));
  sender = pretendSender();
  const [first, second] = await Promise.all([
    runPushCheck({ at: at("09:00"), send: sender.send, people: alex }),
    runPushCheck({ at: at("09:00"), send: sender.send, people: alex }),
  ]);
  check(
    "two checks at the very same moment (9:00 AM summary): sent once, not twice",
    first.sent + second.sent === 1 && sender.calls.length === 2,
    `${first.sent}+${second.sent} sent, ${sender.calls.length} device calls`,
  );

  // 3. A device that's gone is removed; the other still gets it.
  sender = pretendSender((endpoint) => (endpoint === ALEX_LAPTOP ? "gone" : "sent"));
  result = await runPushCheck({ at: at("14:45"), send: sender.send, people: alex });
  check("the laptop is gone: the phone still gets the reminder", result.sent === 1 && result.devicesRemoved === 1, JSON.stringify(result));
  check("...and the gone laptop is removed", (await devicesOf(ALEX)) === 1);

  // 4. Every device failed for now: retried later.
  sender = pretendSender(() => "failed");
  result = await runPushCheck({ at: at("15:45"), send: sender.send, people: alex });
  const afterFail = await labels(ALEX);
  check("every device failed for now: counted as \"retry later\"", result.retryLater === 1 && result.sent === 0, JSON.stringify(result));
  sender = pretendSender();
  result = await runPushCheck({ at: at("15:50"), send: sender.send, people: alex });
  check("...its label was removed, so the 3:50 PM check sends it (\"in 10 min\")", result.sent === 1 && sender.calls[0]?.body === "A task is due in 10 min.", JSON.stringify({ result, calls: sender.calls }));
  check("...and only then recorded", (await labels(ALEX)) === afterFail + 1);

  // 5. A dry run sends and records nothing.
  const before = await labels(ALEX);
  sender = pretendSender();
  result = await runPushCheck({ at: at("16:45"), dryRun: true, send: sender.send, people: alex });
  check("dry run: says what would be sent", result.wouldSend.length === 1 && result.wouldSend[0].body === "A task is due in 15 min.", JSON.stringify(result.wouldSend));
  check("dry run: nothing sent and nothing recorded", sender.calls.length === 0 && (await labels(ALEX)) === before);

  // 6. Old labels are cleared out.
  await owner.query(
    `INSERT INTO "SentNotification" (id, "userId", key, "sentAt") VALUES
       (gen_random_uuid(), $1, 'old-label', now() - interval '4 days'),
       (gen_random_uuid(), $1, 'recent-label', now() - interval '1 day')`,
    [ALEX],
  );
  await runPushCheck({ at: new Date(), send: pretendSender().send, people: alex });
  const kept = await owner.query(`SELECT key FROM "SentNotification" WHERE "userId" = $1 AND key LIKE '%-label'`, [ALEX]);
  check("labels older than 3 days are cleared; newer ones are kept", kept.rows.map((r) => r.key).join(",") === "recent-label", JSON.stringify(kept.rows));

  // 7. Nobody else is touched.
  check("Sam's device was never sent anything, in any run", everyCall.length > 0 && !everyCall.some((c) => c.endpoint === SAM_PHONE));
  check("Sam has no labels and still has their device", (await labels(SAM)) === 0 && (await devicesOf(SAM)) === 1);
  sender = pretendSender();
  result = await runPushCheck({ at: at("13:45"), send: sender.send, people: [{ userId: SAM, timeZone: null }] });
  check("someone with no saved time zone gets nothing", sender.calls.length === 0 && result.due === 0);

  // 8. The who-has-notifications lookup (the one look across accounts).
  const everyone = await listPushRecipients();
  const found = everyone.find((r) => r.userId === ALEX);
  check(
    "the lookup finds people with notifications on, including ones with no saved time zone",
    !!found && found.timeZone === null && everyone.every((r) => typeof r.userId === "string"),
  );
  check("it lists each person once", new Set(everyone.map((r) => r.userId)).size === everyone.length);
  console.log(`      (it found ${everyone.length} people in total; names and ids are never printed)`);
} finally {
  await cleanUp();
  await owner.end();
}

console.log(failures ? `\n${failures} check(s) FAILED.` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
