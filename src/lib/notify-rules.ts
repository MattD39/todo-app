// The notification rules (Phase 9, step 9c): at a given moment, which
// notifications should each person get? Nothing is sent here, and nothing is
// read from the database: the caller (9d) passes everything in. No
// server-only code, so npm run check:notify can test it with a pretend clock.
//
// The rules (agreed with the user, Nov 28):
//   Daily summary
//     - goes out at the first check at or after your summary time, or up to
//       59 minutes later if checks ran late; never past midnight;
//     - at most one per day: its "already sent" label has the date but no
//       time, so changing the time after it went out never sends another;
//     - lists what's due today and anything overdue (the same "overdue" as
//       the Today screen); skipped when both are zero.
//   Task reminders
//     - only for unfinished tasks with a date AND a time (shifts included);
//     - sent once it's your chosen minutes before the task, or later if a
//       check ran late, but never once the task's time has come;
//     - a task whose time changes gets a new reminder (the label includes
//       the date and time).
//   Both
//     - quiet hours skip everything (not sent later);
//     - each kind has its own on/off switch;
//     - task names only appear if "Show task names on the lock screen" is on;
//     - no saved time zone = nothing (guessing could mean 4am).

import { isOverdue, nowIn, type Now } from "./dates";
import { isQuietTime, type NotificationChoices } from "./notification-choices";
import { reminderLink } from "./show-task";

export type NotifyTask = {
  id: string;
  title: string;
  dueDate: string | null; // "YYYY-MM-DD"
  dueTime: string | null; // "HH:MM"
  done: boolean;
};

export type NotifyPerson = {
  userId: string;
  timeZone: string | null; // saved on the account; null = not saved yet
  choices: NotificationChoices;
  tasks: NotifyTask[]; // their unfinished tasks (finished ones are ignored anyway)
  sent: ReadonlySet<string>; // labels of what's already been sent
};

export type Notification = {
  userId: string;
  key: string; // the "already sent" label: the same notification always has the same one
  kind: "summary" | "reminder";
  title: string;
  body: string;
  url: string; // what it opens when tapped: Today for the summary, the task itself for a reminder
};

// A check that runs a little early still counts (e.g. at 1:44:50 for a
// 15-minute reminder before 2:00), so reminders aren't 5 minutes late.
const EARLY_GRACE_MINUTES = 1;
// How long after the summary time it may still go out if checks ran late.
const SUMMARY_WINDOW_MINUTES = 59;
const SUMMARY_NAMES = 3; // names shown in the summary before "+N more"
const MAX_NAME = 60; // longer task names are cut short on the lock screen

// Everything everyone should get at `at`, given what's already been sent.
export function notificationsDue(people: NotifyPerson[], at: Date): Notification[] {
  return people.flatMap((person) => forPerson(person, at));
}

function forPerson(person: NotifyPerson, at: Date): Notification[] {
  const { timeZone, choices } = person;
  if (!timeZone) return [];
  const now = nowIn(timeZone, at);
  if (isQuietTime(choices, now.time)) return [];
  const out: Notification[] = [];
  const summary = choices.morningSummary ? summaryFor(person, now) : null;
  if (summary) out.push(summary);
  if (choices.reminders) out.push(...remindersFor(person, timeZone, at));
  return out;
}

// ─── Daily summary ───────────────────────────────────────────────────────────

function summaryFor(person: NotifyPerson, now: Now): Notification | null {
  const key = `summary:${now.today}`;
  if (person.sent.has(key)) return null;
  const start = toMinutes(person.choices.summaryTime);
  const end = Math.min(start + SUMMARY_WINDOW_MINUTES, 23 * 60 + 59); // never past midnight
  const minute = toMinutes(now.time);
  if (minute < start || minute > end) return null;

  const open = person.tasks.filter((task) => !task.done);
  const overdue = open.filter((task) => isOverdue(task, now));
  const dueToday = open
    .filter((task) => task.dueDate === now.today && !isOverdue(task, now))
    // Timed tasks first, in time order; then the rest A to Z.
    .sort((a, b) => (a.dueTime ?? "99:99").localeCompare(b.dueTime ?? "99:99") || a.title.localeCompare(b.title));
  if (dueToday.length === 0 && overdue.length === 0) return null;

  return {
    userId: person.userId,
    key,
    kind: "summary",
    title: "Today's tasks",
    body: person.choices.showTaskNames
      ? summaryWithNames(dueToday, overdue.length)
      : summaryWithoutNames(dueToday.length, overdue.length),
    url: "/",
  };
}

// "3 tasks due today, 1 overdue." / "1 task due today." / "2 overdue tasks."
function summaryWithoutNames(today: number, overdue: number): string {
  if (today === 0) return `${overdue} overdue ${plural(overdue, "task")}.`;
  const first = `${today} ${plural(today, "task")} due today`;
  return overdue ? `${first}, ${overdue} overdue.` : `${first}.`;
}

// "Due today: Call the dentist, Team shift, Pay rent (+2 more). Overdue: 1."
function summaryWithNames(today: NotifyTask[], overdue: number): string {
  const parts: string[] = [];
  if (today.length) {
    const names = today.slice(0, SUMMARY_NAMES).map((task) => shorten(task.title));
    const more = today.length - names.length;
    parts.push(`Due today: ${names.join(", ")}${more ? ` (+${more} more)` : ""}.`);
  }
  if (overdue) parts.push(`Overdue: ${overdue}.`);
  return parts.join(" ");
}

// ─── Task reminders ──────────────────────────────────────────────────────────

function remindersFor(person: NotifyPerson, timeZone: string, at: Date): Notification[] {
  const lead = person.choices.reminderMinutes;
  const out: Notification[] = [];
  for (const task of person.tasks) {
    if (task.done || !task.dueDate || !task.dueTime) continue;
    const key = `reminder:${task.id}:${task.dueDate}T${task.dueTime}`;
    if (person.sent.has(key)) continue;
    const minutesLeft = (localToInstant(task.dueDate, task.dueTime, timeZone).getTime() - at.getTime()) / 60000;
    if (minutesLeft <= 0 || minutesLeft > lead + EARLY_GRACE_MINUTES) continue;
    const when = dueIn(Math.min(lead, Math.max(1, Math.round(minutesLeft))));
    out.push({
      userId: person.userId,
      key,
      kind: "reminder",
      title: "Reminder",
      body: person.choices.showTaskNames ? `${shorten(task.title)}, due ${when}.` : `A task is due ${when}.`,
      url: reminderLink(task.id),
    });
  }
  return out;
}

// 15 → "in 15 min", 60 → "in 1 hr".
function dueIn(minutes: number): string {
  return minutes >= 60 ? "in 1 hr" : `in ${minutes} min`;
}

// ─── Time helpers ────────────────────────────────────────────────────────────

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

// The real moment a wall-clock time happens in a time zone, e.g. 2026-12-01
// 14:00 in America/Halifax. Works on clock-change days too: it finds the
// zone's offset at that moment rather than assuming one. (A time that doesn't
// exist, like 2:30 on the night clocks go forward, lands an hour later.)
export function localToInstant(day: string, time: string, timeZone: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const asIfUtc = Date.UTC(year, month - 1, date, hours, minutes);
  let guess = asIfUtc - offsetMinutes(asIfUtc, timeZone) * 60000;
  // Once more, in case the first guess fell on the other side of a clock change.
  guess = asIfUtc - offsetMinutes(guess, timeZone) * 60000;
  return new Date(guess);
}

// How far the zone's clock is ahead of UTC at that moment, in minutes
// (Halifax in winter: -240).
function offsetMinutes(instant: number, timeZone: string): number {
  const local = nowIn(timeZone, new Date(instant));
  const [year, month, date] = local.today.split("-").map(Number);
  const [hours, minutes] = local.time.split(":").map(Number);
  const localAsUtc = Date.UTC(year, month - 1, date, hours, minutes);
  return Math.round((localAsUtc - Math.floor(instant / 60000) * 60000) / 60000);
}

function plural(count: number, word: string): string {
  return count === 1 ? word : `${word}s`;
}

function shorten(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  return clean.length > MAX_NAME ? `${clean.slice(0, MAX_NAME - 1).trimEnd()}…` : clean;
}
