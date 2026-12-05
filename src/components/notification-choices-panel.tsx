"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { saveNotificationChoices } from "@/app/push-actions";
import { REMINDER_MINUTES, type NotificationChoices } from "@/lib/notification-choices";
import { segment } from "./form-styles";
import { TimeWheelField } from "./time-wheel";
import type { SettingsLoad } from "@/app/settings-actions";

// Settings → Notifications → your choices: the morning summary and task
// reminders (each on or off), how long before a task, task names on the lock
// screen, and quiet hours. They belong to your account, so they apply on
// every device where notifications are on. Each change saves straight away.
//
// The choices live in the Settings sheet (useNotificationChoices), not in
// the Notifications screen, so leaving that screen and coming back shows what
// you last saved, not what Settings loaded when it opened.

export type NotificationChoicesState = ReturnType<typeof useNotificationChoices>;

export function useNotificationChoices(load: Promise<SettingsLoad>) {
  const [choices, setChoices] = useState<NotificationChoices | null>(null); // null = loading
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; isError: boolean } | null>(null);
  // The choices as the server last saved them, to go back to if a save fails.
  const saved = useRef<NotificationChoices | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Its part of the one Settings request (settings-load.ts).
  useEffect(() => {
    let current = true;
    load.then(({ choices: result }) => {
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
    };
  }, [load]);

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

  return { choices, timeZone, loadError, note, change };
}

export function NotificationChoicesPanel({ prefs }: { prefs: NotificationChoicesState }) {
  const { choices, timeZone, loadError, note, change } = prefs;
  if (loadError) return <p className="mt-1.5 text-[0.9rem] text-high">{loadError}</p>;
  if (!choices) return <p className="mt-1.5 text-[0.9rem] text-muted">Loading your choices…</p>;

  return (
    <div>
      <Switch
        label="Daily summary"
        checked={choices.morningSummary}
        onChange={(on) => void change({ morningSummary: on })}
      >
        What&apos;s due today, and anything overdue. Skipped on days with nothing due.
      </Switch>

      {choices.morningSummary && (
        // Our own wheel with 5-minute steps (see time-wheel.tsx). It saves
        // only on ✓ or a tap outside it, never while spinning.
        <div className="mt-2.5">
          <TimeWheelField
            label="Summary time"
            value={choices.summaryTime}
            onChange={(time) => void change({ summaryTime: time })}
          />
        </div>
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
          <TimeWheelField label="From" value={choices.quietStart} onChange={(time) => void change({ quietStart: time })} />
          <TimeWheelField label="Until" value={choices.quietEnd} onChange={(time) => void change({ quietEnd: time })} />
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
// tappable. Also used for "Notifications on this device"
// (notifications-settings.tsx), where `busy` dims it and stops a second flip
// while it's turning on or off.
export function Switch({
  label,
  checked,
  onChange,
  busy = false,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`mt-3.5 flex items-start gap-3 ${busy ? "cursor-wait" : "cursor-pointer"}`}>
      <span className="flex-1">
        <span className="block text-[0.95rem] font-bold">{label}</span>
        <span className="mt-0.5 block text-[0.85rem] text-muted">{children}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={busy}
        aria-busy={busy}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative mt-0.5 h-[1.75rem] w-[3rem] flex-none rounded-full bg-line transition-colors peer-checked:bg-accent peer-disabled:opacity-50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-[0.1875rem] after:left-[0.1875rem] after:size-[1.375rem] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-[1.25rem]"
      />
    </label>
  );
}

// "America/Halifax" → "Halifax"; "America/Argentina/Buenos_Aires" → "Buenos Aires".
function cityOf(timeZone: string): string {
  return (timeZone.split("/").pop() ?? timeZone).replace(/_/g, " ");
}
