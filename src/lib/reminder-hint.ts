// The small line under a task's date and time in the task editor (Phase 9,
// step 9f): "Reminder at 5:30 PM", or "No reminder: during quiet hours".
// It only promises what will really happen, so it follows the same rules as
// the notification check (src/lib/notify-rules.ts), which runs every 5
// minutes. npm run check:notify checks that the two always agree.
//
// Pure: no server or browser code.

import { nowIn } from "./dates";
import { formatClock } from "./clock";
import { isQuietTime, type NotificationChoices } from "./notification-choices";
import { localToInstant } from "./notify-rules";

// What the editor needs to know about your notification setup.
export type ReminderSetup = Pick<NotificationChoices, "reminderMinutes" | "quietHours" | "quietStart" | "quietEnd"> & {
  on: boolean; // the Reminders switch is on AND at least one of your devices has notifications on
  timeZone: string;
};

export type HintTask = {
  dueDate: string; // "YYYY-MM-DD", or "" for none
  dueTime: string; // "HH:MM", or "" for none
  done: boolean;
  // New task, or its date or time differs from what's saved. A reminder's
  // "already sent" label includes the date and time, so a changed task gets
  // a fresh reminder even if the old one went out.
  changed: boolean;
};

const CHECK_EVERY_MS = 5 * 60_000; // the timer runs at every 5-minute mark
const EARLY_GRACE_MS = 60_000; // same as notify-rules: a check 1 minute early still counts

// The hint for this task, or null for no hint at all. `at` is now.
export function reminderHint(task: HintTask, setup: ReminderSetup, at: Date): string | null {
  // Reminders off, no device to send to, finished, or no date and time: the
  // agreed choice is to show nothing rather than nag.
  if (!setup.on || task.done || !task.dueDate || !task.dueTime) return null;

  const due = localToInstant(task.dueDate, task.dueTime, setup.timeZone).getTime();
  const now = at.getTime();
  if (due <= now) return null; // its time has come: reminders are never sent after that

  // The first check that would send it: the first 5-minute mark at or after
  // (task time − your minutes − 1 minute of grace).
  const firstCheck = nextMark(due - setup.reminderMinutes * 60_000 - EARLY_GRACE_MS);
  // That check already ran and nothing about the task changed: its reminder
  // has (most likely) already gone out, so don't promise another.
  if (firstCheck <= now && !task.changed) return null;

  // A late check still sends it, until the task's time. Quiet hours skip a
  // check without saving it for later, so find the first check that isn't
  // in quiet hours.
  let quietSkipped = false;
  for (let check = Math.max(firstCheck, nextMark(now)); check < due; check += CHECK_EVERY_MS) {
    const local = nowIn(setup.timeZone, new Date(check));
    if (isQuietTime(setup, local.time)) {
      quietSkipped = true;
      continue;
    }
    const dayBefore = local.today !== task.dueDate ? " the day before" : "";
    return `Reminder at ${formatClock(local.time)}${dayBefore}`;
  }
  return quietSkipped ? "No reminder: during quiet hours" : null;
}

// The first 5-minute mark at or after `ms`.
function nextMark(ms: number): number {
  return Math.ceil(ms / CHECK_EVERY_MS) * CHECK_EVERY_MS;
}
