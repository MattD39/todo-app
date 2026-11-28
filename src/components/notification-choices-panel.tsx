"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getNotificationChoices, saveNotificationChoices } from "@/app/push-actions";
import { REMINDER_MINUTES, SUMMARY_TIMES, type NotificationChoices } from "@/lib/notification-choices";
import { dateTimeFix, input, segment } from "./form-styles";

// Settings → Notifications → your choices: the morning summary and task
// reminders (each on or off), how long before a task, task names on the lock
// screen, and quiet hours. They belong to your account, so they apply on
// every device where notifications are on. Each change saves straight away.

export function NotificationChoicesPanel() {
  const [choices, setChoices] = useState<NotificationChoices | null>(null); // null = loading
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; isError: boolean } | null>(null);
  // The choices as the server last saved them, to go back to if a save fails.
  const saved = useRef<NotificationChoices | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const timeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let current = true;
    getNotificationChoices().then((result) => {
      if (!current) return;
      if (result.error !== null) {
        setLoadError(result.error);
        return;
      }
      saved.current = result.choices;
      setChoices(result.choices);
      setTimeZone(result.timeZone);
    });
    return () => {
      current = false;
      clearTimeout(noteTimer.current);
      clearTimeout(timeTimer.current);
    };
  }, []);

  function showNote(text: string, isError: boolean) {
    clearTimeout(noteTimer.current);
    setNote({ text, isError });
    if (!isError) noteTimer.current = setTimeout(() => setNote(null), 2000);
  }

  // Shows the change at once, then saves it. If saving fails, goes back to
  // what was saved before and says why.
  async function change(changes: Partial<NotificationChoices>) {
    setChoices((now) => (now ? { ...now, ...changes } : now));
    const result = await saveNotificationChoices(changes);
    if (result.error !== null) {
      setChoices(saved.current);
      showNote(result.error, true);
      return;
    }
    saved.current = result.choices;
    showNote("Saved.", false);
  }

  // Typing a time on the computer changes it one digit at a time, so wait
  // until it's been still for a moment before saving.
  function changeTime(field: "quietStart" | "quietEnd", value: string) {
    if (!/^\d{2}:\d{2}$/.test(value)) return; // half-typed or cleared
    setChoices((now) => (now ? { ...now, [field]: value } : now));
    clearTimeout(timeTimer.current);
    timeTimer.current = setTimeout(() => void change({ [field]: value }), 700);
  }

  if (loadError) return <p className="mt-3 text-[0.9rem] text-high">{loadError}</p>;
  if (!choices) return <p className="mt-3 text-[0.9rem] text-muted">Loading your choices…</p>;

  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="text-[0.85rem] text-muted">These choices apply on all your devices with notifications on.</p>

      <Switch
        label="Daily summary"
        checked={choices.morningSummary}
        onChange={(on) => void change({ morningSummary: on })}
      >
        What&apos;s due today, and anything overdue. Skipped on days with nothing due.
      </Switch>

      {choices.morningSummary && (
        // A list of 5-minute times rather than a time box: the iPhone's time
        // wheel ignores 5-minute steps, so you could pick 8:03. A list opens
        // as a wheel on iPhone too, and what you pick is exactly what's saved.
        <label className="mt-2.5 flex flex-col gap-[5px] text-[0.8rem] font-bold text-muted">
          Summary time
          <select
            value={choices.summaryTime}
            onChange={(e) => void change({ summaryTime: e.target.value })}
            className={`${input} min-h-[46px]`}
          >
            {SUMMARY_TIMES.map((time) => (
              <option key={time} value={time}>
                {formatClock(time)}
              </option>
            ))}
          </select>
        </label>
      )}

      <Switch label="Task reminders" checked={choices.reminders} onChange={(on) => void change({ reminders: on })}>
        Before each task that has a time, including shifts from schedule photos.
      </Switch>

      {choices.reminders && (
        <fieldset className="mt-2.5">
          <legend className="text-[0.9rem] font-bold">Remind me</legend>
          <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-[10px] bg-sunk p-1">
            {REMINDER_MINUTES.map((minutes) => (
              <label key={minutes} className={`${segment} has-checked:text-ink`}>
                <input
                  type="radio"
                  name="reminder-minutes"
                  value={minutes}
                  checked={choices.reminderMinutes === minutes}
                  onChange={() => void change({ reminderMinutes: minutes })}
                  className="sr-only"
                />
                {minutes === 60 ? "1 hr" : `${minutes} min`}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[0.85rem] text-muted">before the task&apos;s time</p>
        </fieldset>
      )}

      <Switch
        label="Show task names on the lock screen"
        checked={choices.showTaskNames}
        onChange={(on) => void change({ showTaskNames: on })}
      >
        {choices.showTaskNames
          ? "For example: “Call the dentist, due in 15 min”."
          : "Off: notifications just say “A task is due in 15 min”. Open the app to see which."}
      </Switch>

      <Switch label="Quiet hours" checked={choices.quietHours} onChange={(on) => void change({ quietHours: on })}>
        No notifications between these times, including the daily summary if it falls inside. Anything skipped
        isn&apos;t sent later.
      </Switch>

      {choices.quietHours && (
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-[5px] text-[0.8rem] font-bold text-muted">
            From
            <input
              type="time"
              value={choices.quietStart}
              onChange={(e) => changeTime("quietStart", e.target.value)}
              className={`${input} ${dateTimeFix}`}
            />
          </label>
          <label className="flex flex-col gap-[5px] text-[0.8rem] font-bold text-muted">
            Until
            <input
              type="time"
              value={choices.quietEnd}
              onChange={(e) => changeTime("quietEnd", e.target.value)}
              className={`${input} ${dateTimeFix}`}
            />
          </label>
        </div>
      )}

      <p className="mt-3.5 text-[0.85rem] text-muted">
        {timeZone ? (
          <>
            Times follow your time zone: <b className="text-ink">{cityOf(timeZone)}</b> ({timeZone}). It updates by
            itself when you open the app somewhere new.
          </>
        ) : (
          "Your time zone is saved the next time the app loads."
        )}
      </p>

      {/* aria-live: screen readers announce the message when it appears. */}
      <div role="status" aria-live="polite">
        {note && <p className={`mt-2 text-[0.9rem] ${note.isError ? "text-high" : "text-muted"}`}>{note.text}</p>}
      </div>
    </div>
  );
}

// An on/off switch with a short explanation underneath. The whole row is
// tappable.
function Switch({
  label,
  checked,
  onChange,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="mt-3.5 flex cursor-pointer items-start gap-3">
      <span className="flex-1">
        <span className="block text-[0.95rem] font-bold">{label}</span>
        <span className="mt-0.5 block text-[0.85rem] text-muted">{children}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative mt-0.5 h-[28px] w-[48px] flex-none rounded-full bg-line transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-[3px] after:left-[3px] after:size-[22px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-[20px]"
      />
    </label>
  );
}

// "08:05" → "8:05 AM", "00:00" → "12:00 AM", "13:30" → "1:30 PM".
function formatClock(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

// "America/Halifax" → "Halifax"; "America/Argentina/Buenos_Aires" → "Buenos Aires".
function cityOf(timeZone: string): string {
  return (timeZone.split("/").pop() ?? timeZone).replace(/_/g, " ");
}
