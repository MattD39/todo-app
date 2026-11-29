// Tapping a reminder (Phase 9, step 9f): the notification opens the app at
// "/?show=<task id>", and the screen finds that task, scrolls to it and makes
// it glow (the same green glow as after adding a task). Only the task's id is
// in the link, never its name.
//
// Pure: no server or browser code, so npm run check:notify can test it.

export const SHOW_PARAM = "show";

// The link a reminder opens. Always Today first: if the task now lives on
// Upcoming, Today sends you on (see whereToShow).
export function reminderLink(taskId: string): string {
  return `/?${SHOW_PARAM}=${encodeURIComponent(taskId)}`;
}

// The task id from the address bar, or null. Task ids are UUIDs; anything
// else (a typo, something odd pasted in) is ignored.
export function readShowParam(value: string | string[] | undefined): string | null {
  return typeof value === "string" && /^[0-9a-f-]{1,64}$/i.test(value) ? value : null;
}

export type ShowDecision =
  | { kind: "glow" } // it's on this screen: highlight it
  | { kind: "go"; path: string } // it's on the other screen: go there, then highlight it
  | { kind: "gone" }; // finished or deleted since the reminder

// What to do on `screen` for a task from a reminder link. `task` is the
// matching open (unfinished) task, or undefined if there isn't one. Today
// shows overdue, due today and no-date tasks; Upcoming shows the rest (the
// same rule as the lists and addedTaskMessage in views.ts).
export function whereToShow(
  screen: "today" | "upcoming",
  task: { dueDate: string | null } | undefined,
  today: string,
): ShowDecision {
  if (!task) return { kind: "gone" };
  const onToday = !task.dueDate || task.dueDate <= today;
  const belongs = onToday ? "today" : "upcoming";
  if (belongs === screen) return { kind: "glow" };
  return { kind: "go", path: belongs === "today" ? "/" : "/upcoming" };
}
