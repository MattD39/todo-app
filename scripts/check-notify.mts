// Checks the notification rules with a pretend clock (Phase 9, step 9c).
//
// Run with: npm run check:notify
//      or:  npm run check:notify -- --show   (prints a pretend day's notifications)
//
// Free and quick: no Claude, no database, nothing is sent. Makes up people,
// tasks and moments in time, asks src/lib/notify-rules.ts what it would send,
// and checks the answer: the daily summary (your chosen time, the late
// window, never twice a day, skipped when nothing's due), task reminders
// (timing, late checks, changed times), quiet hours, the on/off switches,
// task names on the lock screen, time zones and clock-change days, and
// where tapping a notification takes you, and the task editor's reminder hint.
// Exits with an error if any check fails.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import type { NotificationChoices } from "../src/lib/notification-choices.ts";
import type { Notification, NotifyPerson, NotifyTask } from "../src/lib/notify-rules.ts";
import type { HintTask, ReminderSetup } from "../src/lib/reminder-hint.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": path.join(root, "src") + path.sep } });
const { notificationsDue, localToInstant } = await jiti.import<typeof import("../src/lib/notify-rules.ts")>(
  path.join(root, "src/lib/notify-rules.ts"),
);
const { DEFAULT_CHOICES } = await jiti.import<typeof import("../src/lib/notification-choices.ts")>(
  path.join(root, "src/lib/notification-choices.ts"),
);
const { reminderLink, readShowParam, whereToShow } = await jiti.import<typeof import("../src/lib/show-task.ts")>(
  path.join(root, "src/lib/show-task.ts"),
);
const { reminderHint } = await jiti.import<typeof import("../src/lib/reminder-hint.ts")>(
  path.join(root, "src/lib/reminder-hint.ts"),
);
const { formatClock } = await jiti.import<typeof import("../src/lib/clock.ts")>(path.join(root, "src/lib/clock.ts"));

const HALIFAX = "America/Halifax";
const NEW_YORK = "America/New_York";
const DAY = "2026-12-01"; // a Tuesday in winter
const YESTERDAY = "2026-11-30";
const TOMORROW = "2026-12-02";

// ─── Helpers ─────────────────────────────────────────────────────────────────

let nextId = 0;
function task(title: string, extra: Partial<NotifyTask> = {}): NotifyTask {
  nextId++;
  return { id: `task-${nextId}`, title, dueDate: DAY, dueTime: null, done: false, ...extra };
}

function person(
  options: {
    userId?: string;
    timeZone?: string | null;
    choices?: Partial<NotificationChoices>;
    tasks?: NotifyTask[];
    sent?: string[];
  } = {},
): NotifyPerson {
  return {
    userId: options.userId ?? "alex",
    timeZone: options.timeZone === undefined ? HALIFAX : options.timeZone,
    choices: { ...DEFAULT_CHOICES, ...options.choices },
    tasks: options.tasks ?? [],
    sent: new Set(options.sent ?? []),
  };
}

// What `who` would get at this wall-clock moment in `zone`.
function at(who: NotifyPerson | NotifyPerson[], day: string, time: string, zone = HALIFAX, seconds = 0): Notification[] {
  const moment = new Date(localToInstant(day, time, zone).getTime() + seconds * 1000);
  return notificationsDue(Array.isArray(who) ? who : [who], moment);
}

const kinds = (list: Notification[]) => list.map((n) => n.kind).join(",") || "nothing";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `\n      got: ${detail}` : ""}`);
}

if (process.argv.includes("--show")) {
  showPretendDay();
  process.exit(0);
}

// ─── 1. Daily summary: your chosen time and the late window ─────────────────

{
  const busy = [task("Pay rent")];
  const eight = person({ choices: { summaryTime: "08:00" }, tasks: busy });
  check("summary at 8:00 is sent at 8:00", kinds(at(eight, DAY, "08:00")) === "summary", kinds(at(eight, DAY, "08:00")));
  check("not before its time (7:55)", kinds(at(eight, DAY, "07:55")) === "nothing", kinds(at(eight, DAY, "07:55")));
  check("still sent at 8:55 if earlier checks were missed", kinds(at(eight, DAY, "08:55")) === "summary");
  check("still sent at 8:59", kinds(at(eight, DAY, "08:59")) === "summary");
  check("skipped from 9:00 (the window has closed)", kinds(at(eight, DAY, "09:00")) === "nothing");
  check("the starting time is 9:00", kinds(at(person({ tasks: busy }), DAY, "09:00")) === "summary");
}

{
  // Each person's own time zone: 8:00 in Halifax is 7:00 in New York.
  const halifax = person({ userId: "halifax", timeZone: HALIFAX, choices: { summaryTime: "08:00" }, tasks: [task("A")] });
  const newYork = person({ userId: "newyork", timeZone: NEW_YORK, choices: { summaryTime: "08:00" }, tasks: [task("B")] });
  const atHalifaxEight = at([halifax, newYork], DAY, "08:00", HALIFAX).map((n) => n.userId).join(",");
  const atNewYorkEight = at([halifax, newYork], DAY, "08:00", NEW_YORK).map((n) => n.userId).join(",");
  check("8:00 Halifax time: only the Halifax person gets theirs", atHalifaxEight === "halifax", atHalifaxEight);
  check("8:00 New York time (9:00 Halifax): only the New York person", atNewYorkEight === "newyork", atNewYorkEight);
}

// ─── 2. Never two summaries in one day ───────────────────────────────────────

{
  const busy = [task("Pay rent")];
  const sentToday = person({ choices: { summaryTime: "10:00" }, tasks: busy, sent: [`summary:${DAY}`] });
  check("sent at 8:00, then time changed to 10:00: nothing at 10:00", kinds(at(sentToday, DAY, "10:00")) === "nothing");
  check("...but tomorrow's comes as usual", kinds(at({ ...sentToday, tasks: [task("X", { dueDate: TOMORROW })] }, TOMORROW, "10:00")) === "summary");
  const movedEarlier = person({ choices: { summaryTime: "08:00" }, tasks: busy });
  check("changed from 9:00 to 8:00 at 8:30 (not sent yet): sent at the next check", kinds(at(movedEarlier, DAY, "08:30")) === "summary");
  const sent = at(person({ tasks: busy }), DAY, "09:00");
  check("its label is the date only", sent[0]?.key === `summary:${DAY}`, sent[0]?.key);
}

// ─── 3. Skipped when nothing's due, and the late-evening limit ───────────────

{
  const nothing = person({ tasks: [task("Someday", { dueDate: null }), task("Next week", { dueDate: "2026-12-08" })] });
  check("nothing due today or overdue: no summary", kinds(at(nothing, DAY, "09:00")) === "nothing");
  const onlyOverdue = person({ tasks: [task("Old one", { dueDate: YESTERDAY }), task("Older", { dueDate: "2026-11-20" })] });
  const got = at(onlyOverdue, DAY, "09:00");
  check("only overdue tasks: a summary", kinds(got) === "summary");
  check("...worded \"2 overdue tasks.\"", got[0]?.body === "2 overdue tasks.", got[0]?.body);
  const allDone = person({ tasks: [task("Done already", { done: true })] });
  check("only finished tasks: no summary", kinds(at(allDone, DAY, "09:00")) === "nothing");

  const late = person({ choices: { summaryTime: "23:30" }, tasks: [task("Late", { dueDate: DAY }), task("Tomorrow", { dueDate: TOMORROW })] });
  check("summary at 11:30 PM: still sent at 11:55 PM", kinds(at(late, DAY, "23:55")) === "summary");
  check("...but never after midnight (12:05 AM)", kinds(at(late, TOMORROW, "00:05")) === "nothing");
}

// ─── 4. The summary's wording ────────────────────────────────────────────────

{
  const tasks = [
    task("Pay rent"),
    task("Call the dentist", { dueTime: "10:30" }),
    task("Team shift", { dueTime: "14:00" }),
    task("Buy milk", { dueDate: YESTERDAY }),
  ];
  const hidden = at(person({ tasks }), DAY, "09:00")[0];
  check("names hidden: \"3 tasks due today, 1 overdue.\"", hidden?.body === "3 tasks due today, 1 overdue.", hidden?.body);
  check("names hidden: no task name anywhere", !JSON.stringify(hidden).match(/rent|dentist|shift|milk/i));
  const five = [...tasks, task("Water plants"), task("Email the landlord")];
  const shown = at(person({ tasks: five, choices: { showTaskNames: true } }), DAY, "09:00")[0];
  check(
    "names shown: timed tasks first, 3 names then \"+N more\"",
    shown?.body === "Due today: Call the dentist, Team shift, Email the landlord (+2 more). Overdue: 1.",
    shown?.body,
  );
  const one = at(person({ tasks: [task("Pay rent")] }), DAY, "09:00")[0];
  check("one task: \"1 task due today.\"", one?.body === "1 task due today.", one?.body);
  const earlyTask = person({ choices: { summaryTime: "08:00" }, tasks: [task("Early", { dueTime: "07:00" })] });
  check("a 7:00 AM task at an 8:00 summary counts as overdue (like the Today screen)", at(earlyTask, DAY, "08:00")[0]?.body === "1 overdue task.", at(earlyTask, DAY, "08:00")[0]?.body);
  check("summary switched off: no summary", kinds(at(person({ tasks, choices: { morningSummary: false } }), DAY, "09:00")) === "nothing");
}

// ─── 5. Task reminders: timing ───────────────────────────────────────────────

{
  const two = () => person({ tasks: [task("Team shift", { dueTime: "14:00" })], choices: { morningSummary: false } });
  check("2:00 PM task, 15 min before: nothing at 1:40", kinds(at(two(), DAY, "13:40")) === "nothing");
  check("a reminder at 1:45", kinds(at(two(), DAY, "13:45")) === "reminder");
  check("a check 10 seconds early (1:44:50) still counts", kinds(at(two(), DAY, "13:44", HALIFAX, 50)) === "reminder");
  const late = at(two(), DAY, "13:55");
  check("still sent at 1:55 if earlier checks were missed", kinds(late) === "reminder");
  check("...and says how long is really left (\"in 5 min\")", late[0]?.body === "A task is due in 5 min.", late[0]?.body);
  check("nothing once it's 2:00", kinds(at(two(), DAY, "14:00")) === "nothing");
  check("nothing at 2:05", kinds(at(two(), DAY, "14:05")) === "nothing");

  const thirty = person({ tasks: [task("Shift", { dueTime: "14:00" })], choices: { morningSummary: false, reminderMinutes: 30 } });
  check("30 min before: a reminder at 1:30, not at 1:25", kinds(at(thirty, DAY, "13:30")) === "reminder" && kinds(at(thirty, DAY, "13:25")) === "nothing");
  const hour = at(person({ tasks: [task("Shift", { dueTime: "14:00" })], choices: { morningSummary: false, reminderMinutes: 60 } }), DAY, "13:00");
  check("1 hr before: worded \"in 1 hr\"", hour[0]?.body === "A task is due in 1 hr.", hour[0]?.body);

  const lastMinute = at(person({ tasks: [task("Quick call", { dueTime: "14:00" })] }), DAY, "13:50");
  check("added at the last minute (due in 10 min): reminded at once, \"in 10 min\"", lastMinute[0]?.body === "A task is due in 10 min.", lastMinute[0]?.body);
  const midnight = person({ tasks: [task("Night shift", { dueDate: TOMORROW, dueTime: "00:10" })], choices: { morningSummary: false } });
  check("a 12:10 AM task tomorrow is reminded at 11:55 PM tonight", kinds(at(midnight, DAY, "23:55")) === "reminder");
}

// ─── 6. Task reminders: which tasks, and no doubles ──────────────────────────

{
  const quiet = { morningSummary: false };
  check("a finished task: no reminder", kinds(at(person({ choices: quiet, tasks: [task("Done", { dueTime: "14:00", done: true })] }), DAY, "13:45")) === "nothing");
  check("a task with a date but no time: no reminder", kinds(at(person({ choices: quiet, tasks: [task("Pay rent")] }), DAY, "13:45")) === "nothing");
  check("a task with no date: no reminder", kinds(at(person({ choices: quiet, tasks: [task("Someday", { dueDate: null })] }), DAY, "13:45")) === "nothing");
  const shift = task("Team shift", { dueTime: "14:00" });
  const first = at(person({ choices: quiet, tasks: [shift] }), DAY, "13:45")[0];
  check("its label has the task, date and time", first?.key === `reminder:${shift.id}:${DAY}T14:00`, first?.key);
  check("already sent: not sent again at 1:50", kinds(at(person({ choices: quiet, tasks: [shift], sent: [first.key] }), DAY, "13:50")) === "nothing");
  const moved = { ...shift, dueTime: "15:00" };
  check("moved to 3:00 after its reminder: a new reminder at 2:45", kinds(at(person({ choices: quiet, tasks: [moved], sent: [first.key] }), DAY, "14:45")) === "reminder");
  check("reminders switched off: none", kinds(at(person({ choices: { ...quiet, reminders: false }, tasks: [shift] }), DAY, "13:45")) === "nothing");
  const two = at(person({ choices: quiet, tasks: [task("A", { dueTime: "14:00" }), task("B", { dueTime: "14:00" })] }), DAY, "13:45");
  check("two tasks at the same time: one notification each", two.length === 2 && two[0].key !== two[1].key);
  const both = at(person({ choices: { summaryTime: "13:45" }, tasks: [task("A", { dueTime: "14:00" })] }), DAY, "13:45");
  check("summary and a reminder due at the same check: both sent", kinds(both) === "summary,reminder", kinds(both));
}

// ─── 7. Task names on the lock screen ────────────────────────────────────────

{
  const shift = [task("Call the dentist", { dueTime: "14:00" })];
  const hidden = at(person({ tasks: shift, choices: { morningSummary: false } }), DAY, "13:45")[0];
  const shown = at(person({ tasks: shift, choices: { morningSummary: false, showTaskNames: true } }), DAY, "13:45")[0];
  check("names hidden: \"A task is due in 15 min.\"", hidden?.body === "A task is due in 15 min." && hidden?.title === "Reminder", hidden?.body);
  check("names shown: \"Call the dentist, due in 15 min.\"", shown?.body === "Call the dentist, due in 15 min.", shown?.body);
  const long = at(person({ tasks: [task("x".repeat(100), { dueTime: "14:00" })], choices: { morningSummary: false, showTaskNames: true } }), DAY, "13:45")[0];
  check("a very long name is cut short with …", !!long && long.body.length < 90 && long.body.includes("…"), long?.body);
}

// ─── 8. Quiet hours ──────────────────────────────────────────────────────────

{
  const quietNight = { quietHours: true, quietStart: "23:45", quietEnd: "07:00", morningSummary: false };
  const early = [task("Early start", { dueTime: "07:10" })];
  check("quiet 11:45 PM–7:00 AM: a reminder due at 6:55 is skipped", kinds(at(person({ choices: quietNight, tasks: early }), DAY, "06:55")) === "nothing");
  const after = at(person({ choices: quietNight, tasks: early }), DAY, "07:00");
  check("...and at 7:00 it's allowed (\"in 10 min\")", after[0]?.body === "A task is due in 10 min.", after[0]?.body);
  const blocksSummary = person({ choices: { quietHours: true, quietStart: "07:00", quietEnd: "09:00", summaryTime: "08:00" }, tasks: [task("Pay rent")] });
  const allWindow = ["08:00", "08:30", "08:55"].map((t) => kinds(at(blocksSummary, DAY, t))).join(",");
  check("quiet hours that cover the summary time block the summary (the whole window)", allWindow === "nothing,nothing,nothing", allWindow);
  check("...and it isn't sent later (9:00)", kinds(at(blocksSummary, DAY, "09:00")) === "nothing");
  check("quiet hours switched off: nothing is blocked", kinds(at(person({ choices: { ...quietNight, quietHours: false }, tasks: early }), DAY, "06:55")) === "reminder");
}

// ─── 9. Time zones and clock-change days ─────────────────────────────────────

{
  check("no saved time zone: nothing at all", kinds(at(person({ timeZone: null, tasks: [task("Pay rent")] }), DAY, "09:00")) === "nothing");
  check("winter: 8:00 AM Halifax is 12:00 UTC", localToInstant(DAY, "08:00", HALIFAX).toISOString() === "2026-12-01T12:00:00.000Z");
  check("summer: 8:00 AM Halifax is 11:00 UTC", localToInstant("2026-07-01", "08:00", HALIFAX).toISOString() === "2026-07-01T11:00:00.000Z");
  // Clocks go forward on Sun Mar 8, 2026 and back on Sun Nov 1, 2026.
  for (const day of ["2026-03-08", "2026-11-01"]) {
    const changeDay = person({ choices: { summaryTime: "08:00" }, tasks: [task("Pay rent", { dueDate: day }), task("Shift", { dueDate: day, dueTime: "14:00" })] });
    check(`clock-change day ${day}: the summary comes at 8:00 wall-clock time`, kinds(at(changeDay, day, "08:00")).startsWith("summary"));
    const reminder = at({ ...changeDay, choices: { ...changeDay.choices, morningSummary: false } }, day, "13:45");
    check(`clock-change day ${day}: the 2:00 PM reminder comes at 1:45 ("in 15 min")`, reminder[0]?.body === "A task is due in 15 min.", reminder[0]?.body);
  }
}

// ─── 10. Tapping a notification ──────────────────────────────────────────────

{
  const id = "3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f";
  const shift = { ...task("Team shift", { dueTime: "14:00" }), id };
  const both = at(person({ choices: { summaryTime: "13:45" }, tasks: [shift] }), DAY, "13:45");
  check("the summary opens Today", both[0]?.url === "/", both[0]?.url);
  check("a reminder opens Today with that task picked out (its id only)", both[1]?.url === `/?show=${id}`, both[1]?.url);
  const named = at(person({ choices: { morningSummary: false, showTaskNames: true }, tasks: [shift] }), DAY, "13:45")[0];
  check("the task name is never in the link, even with names on", !!named && !named.url.includes("Team"), named?.url);
  check("the id is read back from the link", readShowParam(new URL(reminderLink(id), "https://x").searchParams.get("show") ?? undefined) === id);
  check("an odd value in the link is ignored", readShowParam("<script>") === null && readShowParam(["a", "b"]) === null && readShowParam(undefined) === null);
  check("due today, on Today: highlight it there", whereToShow("today", { dueDate: DAY }, DAY).kind === "glow");
  check("overdue or no date, on Today: highlight it there", whereToShow("today", { dueDate: YESTERDAY }, DAY).kind === "glow" && whereToShow("today", { dueDate: null }, DAY).kind === "glow");
  const later = whereToShow("today", { dueDate: TOMORROW }, DAY);
  check("due tomorrow (e.g. a 12:05 AM task): go to Upcoming", later.kind === "go" && later.path === "/upcoming", JSON.stringify(later));
  check("on Upcoming and due tomorrow: highlight it there", whereToShow("upcoming", { dueDate: TOMORROW }, DAY).kind === "glow");
  const back = whereToShow("upcoming", { dueDate: DAY }, DAY);
  check("on Upcoming but due today: go to Today", back.kind === "go" && back.path === "/", JSON.stringify(back));
  check("finished or deleted since: say so", whereToShow("today", undefined, DAY).kind === "gone");
}

// ─── 11. The "Reminder at 5:30 PM" hint in the task editor ───────────────────

{
  const setup = (extra: Partial<ReminderSetup> = {}): ReminderSetup => ({
    on: true,
    reminderMinutes: 15,
    quietHours: false,
    quietStart: "22:00",
    quietEnd: "07:00",
    timeZone: HALIFAX,
    ...extra,
  });
  const moment = (day: string, time: string, seconds = 0) => new Date(localToInstant(day, time, HALIFAX).getTime() + seconds * 1000);
  const hint = (t: Partial<HintTask>, s: Partial<ReminderSetup> = {}, now = moment(DAY, "12:00")) =>
    reminderHint({ dueDate: DAY, dueTime: "17:45", done: false, changed: true, ...t }, setup(s), now);

  check('5:45 PM task, 15 min: "Reminder at 5:30 PM"', hint({}) === "Reminder at 5:30 PM", String(hint({})));
  check('60 min before: "Reminder at 4:45 PM"', hint({}, { reminderMinutes: 60 }) === "Reminder at 4:45 PM", String(hint({}, { reminderMinutes: 60 })));
  check("a time between checks: the check that really sends it (5:47 → 5:35)", hint({ dueTime: "17:47" }) === "Reminder at 5:35 PM", String(hint({ dueTime: "17:47" })));
  const early = hint({ dueDate: TOMORROW, dueTime: "00:10" });
  check('12:10 AM task: "Reminder at 11:55 PM the day before"', early === "Reminder at 11:55 PM the day before", String(early));
  check("reminders switched off, or no device: no hint", hint({}, { on: false }) === null);
  check("no time, or no date: no hint", hint({ dueTime: "" }) === null && hint({ dueDate: "", dueTime: "" }) === null);
  check("a finished task: no hint", hint({ done: true }) === null);
  check("its time has passed: no hint", hint({ dueTime: "11:00" }) === null);
  const quiet = { quietHours: true, quietStart: "17:00", quietEnd: "19:00" };
  check('reminder in quiet hours: "No reminder: during quiet hours"', hint({}, quiet) === "No reminder: during quiet hours", String(hint({}, quiet)));
  const morning = hint({ dueTime: "07:05" }, { quietHours: true, quietStart: "22:00", quietEnd: "07:00" }, moment(DAY, "01:00"));
  check("quiet hours end before the task: the first check after them (7:00 AM)", morning === "Reminder at 7:00 AM", String(morning));
  const lateNew = hint({ dueTime: "12:10" }, {}, moment(DAY, "12:01"));
  check("added 9 minutes before: the next check sends it (12:05 PM)", lateNew === "Reminder at 12:05 PM", String(lateNew));
  const lateSame = hint({ dueTime: "12:10", changed: false }, {}, moment(DAY, "12:01"));
  check("unchanged task whose reminder time has passed: no hint (it's been sent)", lateSame === null, String(lateSame));
  check("too close for any check: no hint", hint({ dueTime: "12:03" }, {}, moment(DAY, "12:01")) === null);

  // The hint and the real rules must always agree. For many task times,
  // lead times, quiet hours and "now" moments, run the real rules at every
  // 5-minute check and see what (and when) they'd send.
  let disagreements = 0;
  let firstDisagreement = "";
  const quietOptions: Partial<ReminderSetup>[] = [{}, { quietHours: true, quietStart: "17:00", quietEnd: "17:40" }, { quietHours: true, quietStart: "23:50", quietEnd: "00:05" }];
  for (const lead of [5, 15, 30, 60] as const) {
    for (const quietChoice of quietOptions) {
      for (const dueTime of ["17:45", "17:47", "17:31", "00:02", "18:00"]) {
        const dueDate = dueTime < "01:00" ? TOMORROW : DAY;
        for (const nowTime of ["12:00", "16:50", "17:20", "17:33", "17:44", "23:40"]) {
          const now = moment(DAY, nowTime, 20);
          const s = setup({ reminderMinutes: lead, ...quietChoice });
          const got = reminderHint({ dueDate, dueTime, done: false, changed: true }, s, now);
          const t = task("Check", { dueDate, dueTime });
          const choices = { morningSummary: false, reminderMinutes: lead, quietHours: s.quietHours, quietStart: s.quietStart, quietEnd: s.quietEnd };
          const due = localToInstant(dueDate, dueTime, HALIFAX).getTime();
          let expected: string | null = null;
          let quietSkipped = false;
          for (let mark = Math.ceil(now.getTime() / 300_000) * 300_000; mark < due; mark += 300_000) {
            const sends = notificationsDue([person({ choices, tasks: [t] })], new Date(mark)).length > 0;
            if (sends) {
              const local = new Intl.DateTimeFormat("en-CA", { timeZone: HALIFAX, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(mark));
              const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: HALIFAX }).format(new Date(mark));
              expected = `Reminder at ${formatClock(local)}${localDay !== dueDate ? " the day before" : ""}`;
              break;
            }
            if (notificationsDue([person({ choices: { ...choices, quietHours: false }, tasks: [t] })], new Date(mark)).length > 0) quietSkipped = true;
          }
          if (!expected && quietSkipped) expected = "No reminder: during quiet hours";
          if (got !== expected) {
            disagreements++;
            firstDisagreement ||= `lead ${lead}, quiet ${JSON.stringify(quietChoice)}, task ${dueDate} ${dueTime}, now ${nowTime}: hint "${got}", rules "${expected}"`;
          }
        }
      }
    }
  }
  check("the hint always matches what the real rules send, and when (360 cases)", disagreements === 0, firstDisagreement);
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
if (failures) process.exit(1);

// ─── --show: a pretend day ───────────────────────────────────────────────────

// A made-up Tuesday in Halifax, checked every 5 minutes like the real server
// will be, remembering what's been sent. Printed twice: names hidden (the
// starting choice) and names shown.
function showPretendDay() {
  const tasks = [
    task("Buy milk", { dueDate: YESTERDAY }),
    task("Pay rent"),
    task("Call the dentist", { dueTime: "10:30" }),
    task("Shift 2-10 pm", { dueTime: "14:00" }),
    task("Gym", { dueTime: "18:00", done: true }),
    task("Team meeting", { dueDate: TOMORROW, dueTime: "09:00" }),
  ];
  console.log(`A pretend day: Tuesday ${DAY}, in Halifax. Nothing is sent; this only shows what would be.`);
  console.log("Tasks: Buy milk (overdue, from yesterday) | Pay rent (today, no time) | Call the dentist (10:30 AM)");
  console.log("       Shift 2-10 pm (2:00 PM) | Gym (6:00 PM, already done) | Team meeting (tomorrow 9:00 AM)");
  for (const showTaskNames of [false, true]) {
    const choices = { ...DEFAULT_CHOICES, showTaskNames };
    console.log(
      `\nChoices: summary at ${formatClock(choices.summaryTime)}, reminders ${choices.reminderMinutes} min before, ` +
        `task names ${showTaskNames ? "SHOWN" : "hidden"} on the lock screen, quiet hours off`,
    );
    const sent = new Set<string>();
    for (let minute = 0; minute < 24 * 60; minute += 5) {
      const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      const who: NotifyPerson = { userId: "you", timeZone: HALIFAX, choices, tasks, sent };
      for (const n of notificationsDue([who], localToInstant(DAY, time, HALIFAX))) {
        sent.add(n.key);
        console.log(`  ${formatClock(time).padStart(8)}   ${n.title}: ${n.body}`);
      }
    }
  }
  console.log("\nNothing else would be sent that day.");
}
