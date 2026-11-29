// Your notification choices (Phase 9, step 9b): what they can be, their
// starting values, and the check on what a browser sends. No server-only code,
// so npm run check:push can test it for free.
//
// The choices belong to your account, not to one device: the same ones apply
// to every phone or computer where notifications are on.

export type NotificationChoices = {
  morningSummary: boolean; // the daily summary: what's due today, and anything overdue
  summaryTime: string; // when it comes: "HH:MM", 24-hour, always on a 5-minute step
  reminders: boolean; // before each task that has a time
  reminderMinutes: ReminderMinutes; // how long before
  showTaskNames: boolean; // show task names on the lock screen (off = "A task is due…")
  quietHours: boolean;
  quietStart: string; // "HH:MM", 24-hour
  quietEnd: string; // "HH:MM"; earlier than quietStart = runs past midnight
};

export const REMINDER_MINUTES = [5, 15, 30, 60] as const;
export type ReminderMinutes = (typeof REMINDER_MINUTES)[number];

// What you get before changing anything (chosen with the user, Nov 28).
export const DEFAULT_CHOICES: NotificationChoices = {
  morningSummary: true,
  summaryTime: "09:00",
  reminders: true,
  reminderMinutes: 15,
  showTaskNames: false,
  quietHours: false,
  quietStart: "22:00",
  quietEnd: "07:00",
};

// Thrown with a message that's safe to show to the user.
export class ChoicesError extends Error {}

// The server checks every 5 minutes, so the summary time and quiet hours are
// always on a 5-minute step (8:00, 8:05 …, never 8:03), like the time wheel.
const FIVE_MINUTE_TIME = /^([01]\d|2[0-3]):[0-5][05]$/;

// Every time the summary can be set to: "00:00", "00:05", … "23:55".
export const SUMMARY_TIMES: readonly string[] = Array.from({ length: 24 * 12 }, (_, i) => {
  const hours = String(Math.floor(i / 12)).padStart(2, "0");
  const minutes = String((i % 12) * 5).padStart(2, "0");
  return `${hours}:${minutes}`;
});

// Checks a change from the browser: only known choices, each a valid value.
// Returns just the choices being changed. Throws ChoicesError otherwise.
export function cleanChanges(input: unknown): Partial<NotificationChoices> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ChoicesError("That change isn't valid.");
  const changes: Partial<NotificationChoices> = {};
  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case "morningSummary":
      case "reminders":
      case "showTaskNames":
      case "quietHours":
        if (typeof value !== "boolean") throw new ChoicesError("That change isn't valid.");
        changes[key] = value;
        break;
      case "reminderMinutes":
        if (!REMINDER_MINUTES.includes(value as ReminderMinutes)) {
          throw new ChoicesError("Reminders can be 5, 15, 30 or 60 minutes before.");
        }
        changes.reminderMinutes = value as ReminderMinutes;
        break;
      case "summaryTime":
        if (typeof value !== "string" || !FIVE_MINUTE_TIME.test(value)) {
          throw new ChoicesError("Pick a summary time from the wheel.");
        }
        changes.summaryTime = value;
        break;
      case "quietStart":
      case "quietEnd":
        if (typeof value !== "string" || !FIVE_MINUTE_TIME.test(value)) {
          throw new ChoicesError("Pick a time for quiet hours from the wheel.");
        }
        changes[key] = value;
        break;
      default:
        throw new ChoicesError("That change isn't valid.");
    }
  }
  return changes;
}

// Applies a change and checks the result as a whole.
export function mergeChoices(current: NotificationChoices, changes: Partial<NotificationChoices>): NotificationChoices {
  const next = { ...current, ...changes };
  if (next.quietStart === next.quietEnd) {
    throw new ChoicesError("Quiet hours need different start and end times.");
  }
  return next;
}

// Is this time of day ("HH:MM", in your own time zone) inside quiet hours?
// Quiet hours include the start minute and end just before the end minute,
// so 22:00–07:00 is quiet at 22:00 and 06:59, but not at 07:00.
export function isQuietTime(
  choices: Pick<NotificationChoices, "quietHours" | "quietStart" | "quietEnd">,
  time: string,
): boolean {
  if (!choices.quietHours) return false;
  const { quietStart: start, quietEnd: end } = choices;
  // "HH:MM" strings sort the same way as the times they stand for.
  return start < end ? time >= start && time < end : time >= start || time < end;
}
