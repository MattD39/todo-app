import "server-only";
import { getCurrentUser } from "./auth";
import { runAsUser, type Db } from "./db";
import {
  DEFAULT_CHOICES,
  REMINDER_MINUTES,
  cleanChanges,
  mergeChoices,
  type NotificationChoices,
  type ReminderMinutes,
} from "./notification-choices";
import type { ReminderSetup } from "./reminder-hint";

// Reads and saves the signed-in person's notification choices (Settings →
// Notifications). Like everything else, runs as that user, so the database
// only ever shows their own row.

export async function getChoices(): Promise<NotificationChoices> {
  const user = await getCurrentUser();
  return runAsUser(user.id, (tx) => readChoices(tx, user.id));
}

// Saves a change (only the choices being changed) and returns all of them.
// Throws ChoicesError (safe to show) if the change isn't valid.
export async function saveChoices(input: unknown): Promise<NotificationChoices> {
  const changes = cleanChanges(input);
  const user = await getCurrentUser();
  return runAsUser(user.id, async (tx) => {
    const next = mergeChoices(await readChoices(tx, user.id), changes);
    // Written by hand: the first save adds the row, later ones change it.
    // (Prisma's upsert would also try to rewrite userId, which app_user may
    // never change.)
    await tx.$executeRaw`
      INSERT INTO "NotificationSettings"
        ("userId", "morningSummary", "summaryTime", "reminders", "reminderMinutes", "showTaskNames", "quietHours", "quietStart", "quietEnd")
      VALUES (${user.id}::uuid, ${next.morningSummary}, ${next.summaryTime}, ${next.reminders}, ${next.reminderMinutes},
              ${next.showTaskNames}, ${next.quietHours}, ${next.quietStart}, ${next.quietEnd})
      ON CONFLICT ("userId") DO UPDATE SET
        "morningSummary" = EXCLUDED."morningSummary",
        "summaryTime" = EXCLUDED."summaryTime",
        "reminders" = EXCLUDED."reminders",
        "reminderMinutes" = EXCLUDED."reminderMinutes",
        "showTaskNames" = EXCLUDED."showTaskNames",
        "quietHours" = EXCLUDED."quietHours",
        "quietStart" = EXCLUDED."quietStart",
        "quietEnd" = EXCLUDED."quietEnd"`;
    return next;
  });
}

// What the task editor needs for its "Reminder at 5:30 PM" hint
// (src/lib/reminder-hint.ts): the reminder choices, and whether any of
// your devices has notifications on (reminders go to all of them).
export async function getReminderSetup(): Promise<Omit<ReminderSetup, "timeZone">> {
  const user = await getCurrentUser();
  return runAsUser(user.id, async (tx) => {
    const choices = await readChoices(tx, user.id);
    const devices = await tx.pushDevice.count({ where: { userId: user.id } });
    const { reminderMinutes, quietHours, quietStart, quietEnd } = choices;
    return { on: choices.reminders && devices > 0, reminderMinutes, quietHours, quietStart, quietEnd };
  });
}

// Also used by the server's notification check (src/lib/push-run.ts), inside runAsUser.
export async function readChoices(tx: Db, userId: string): Promise<NotificationChoices> {
  const row = await tx.notificationSettings.findUnique({ where: { userId } });
  if (!row) return { ...DEFAULT_CHOICES };
  return {
    morningSummary: row.morningSummary,
    summaryTime: row.summaryTime,
    reminders: row.reminders,
    // The database only allows these values; this just keeps the type exact.
    reminderMinutes: REMINDER_MINUTES.includes(row.reminderMinutes as ReminderMinutes)
      ? (row.reminderMinutes as ReminderMinutes)
      : DEFAULT_CHOICES.reminderMinutes,
    showTaskNames: row.showTaskNames,
    quietHours: row.quietHours,
    quietStart: row.quietStart,
    quietEnd: row.quietEnd,
  };
}
