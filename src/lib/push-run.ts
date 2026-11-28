import "server-only";
import { isValidTimeZone } from "./dates";
import { listPushRecipients, runAsUser, type Db } from "./db";
import { readChoices } from "./notification-settings";
import { notificationsDue, type Notification, type NotifyPerson } from "./notify-rules";
import { sendToDevice, type PushMessage, type SendResult } from "./push";

// ─────────────────────────────────────────────────────────────────────────────
// The server's notification check (Phase 9, step 9d). Run by the secret page
// /api/push/run (every 5 minutes once 9e switches on the timer). For each
// person with notifications on:
//   1. read their choices, unfinished tasks and what's already been sent,
//      as them (runAsUser), so the database's privacy rules still apply;
//   2. ask the rules (notify-rules.ts) what's due right now;
//   3. record each one as sent FIRST, then send it to all their devices.
//
// Recording first means two checks running at once can't both send it: the
// second finds the label already there. If every device failed for a reason
// that may pass, the label is removed again so a later check can retry
// (chosen with the user: a missed notification is better than a double).
// Devices the push service says are gone are forgotten.
//
// Nothing here logs task names or message text, only counts.
// ─────────────────────────────────────────────────────────────────────────────

const KEEP_SENT_DAYS = 3; // labels are only needed to stop doubles

export type Sender = (device: Device, message: PushMessage) => Promise<SendResult>;
type Device = { id: string; endpoint: string; p256dh: string; auth: string };

export type RunOptions = {
  at: Date; // "now" (a pretend time when testing)
  dryRun?: boolean; // work out what would be sent; send and record nothing
  send?: Sender; // how to send (a pretend sender in npm run check:send)
  // Only these people (npm run check:send uses made-up ones). Normally
  // everyone with notifications on, from listPushRecipients().
  people?: { userId: string; timeZone: string | null }[];
};

export type RunResult = {
  people: number; // people with notifications on
  due: number; // notifications the rules said were due
  sent: number; // delivered to at least one device
  alreadySent: number; // another check got there first
  retryLater: number; // every device failed for now; will be tried again
  devicesRemoved: number; // the push service said they're gone
  wouldSend: (Notification & { devices: number })[]; // dry runs only
};

export async function runPushCheck({ at, dryRun = false, send = sendToDevice, people }: RunOptions): Promise<RunResult> {
  const recipients = people ?? (await listPushRecipients());
  const result: RunResult = {
    people: recipients.length,
    due: 0,
    sent: 0,
    alreadySent: 0,
    retryLater: 0,
    devicesRemoved: 0,
    wouldSend: [],
  };

  for (const { userId, timeZone } of recipients) {
    try {
      await checkPerson(userId, timeZone && isValidTimeZone(timeZone) ? timeZone : null, at, dryRun, send, result);
    } catch (error) {
      // One person's problem mustn't stop everyone else's notifications.
      console.error("Notification check failed for one person:", (error as Error).message);
    }
  }
  return result;
}

async function checkPerson(
  userId: string,
  timeZone: string | null,
  at: Date,
  dryRun: boolean,
  send: Sender,
  result: RunResult,
) {
  // 1. Everything the rules need, read as this person.
  const { person, devices } = await runAsUser(userId, async (tx) => {
    if (!dryRun) await clearOldLabels(tx, userId, at);
    const [choices, tasks, sent, devices] = await Promise.all([
      readChoices(tx, userId),
      tx.task.findMany({
        where: { userId, done: false },
        select: { id: true, title: true, dueDate: true, dueTime: true, done: true },
      }),
      tx.sentNotification.findMany({ where: { userId }, select: { key: true } }),
      tx.pushDevice.findMany({ where: { userId }, select: { id: true, endpoint: true, p256dh: true, auth: true } }),
    ]);
    const person: NotifyPerson = {
      userId,
      timeZone,
      choices,
      tasks: tasks.map((task) => ({ ...task, dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null })),
      sent: new Set(sent.map((row) => row.key)),
    };
    return { person, devices };
  });
  if (devices.length === 0) return;

  // 2. What's due right now.
  const due = notificationsDue([person], at);
  result.due += due.length;
  if (dryRun) {
    result.wouldSend.push(...due.map((n) => ({ ...n, devices: devices.length })));
    return;
  }

  // 3. Record, then send.
  const gone = new Set<string>();
  for (const notification of due) {
    const claimed = await runAsUser(userId, (tx) => claim(tx, userId, notification.key));
    if (!claimed) {
      result.alreadySent++;
      continue;
    }
    const message: PushMessage = { title: notification.title, body: notification.body, url: notification.url };
    const live = devices.filter((device) => !gone.has(device.id));
    const outcomes = await Promise.all(live.map(async (device) => [device, await send(device, message)] as const));
    for (const [device, outcome] of outcomes) if (outcome === "gone") gone.add(device.id);

    if (outcomes.some(([, outcome]) => outcome === "sent")) {
      result.sent++;
    } else if (outcomes.some(([, outcome]) => outcome === "failed")) {
      // Nothing got through, for a reason that may pass: let a later check retry.
      await runAsUser(userId, (tx) =>
        tx.sentNotification.deleteMany({ where: { userId, key: notification.key } }),
      );
      result.retryLater++;
    }
    // (Every device gone: nothing to retry, so the label stays.)
  }

  if (gone.size) {
    await runAsUser(userId, (tx) => tx.pushDevice.deleteMany({ where: { userId, id: { in: [...gone] } } }));
    result.devicesRemoved += gone.size;
  }
}

// Records a label as sent. false = it was already there (sent before, or by
// another check running at the same moment). Written by hand: app_user may
// only fill in id, userId and key (the database clock sets sentAt).
async function claim(tx: Db, userId: string, key: string): Promise<boolean> {
  const added = await tx.$executeRaw`
    INSERT INTO "SentNotification" ("id", "userId", "key")
    VALUES (gen_random_uuid(), ${userId}::uuid, ${key})
    ON CONFLICT ("userId", "key") DO NOTHING`;
  return added === 1;
}

async function clearOldLabels(tx: Db, userId: string, at: Date) {
  const cutoff = new Date(Math.min(at.getTime(), Date.now()) - KEEP_SENT_DAYS * 24 * 60 * 60 * 1000);
  await tx.sentNotification.deleteMany({ where: { userId, sentAt: { lt: cutoff } } });
}
