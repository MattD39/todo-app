import { useLayoutEffect, type RefObject, type SyntheticEvent } from "react";

// Opening the app's pop-ups (<dialog> boxes) safely. Every pop-up goes
// through here: the confirm box, the task sheet, Settings, "Sign in again",
// and the Lists boxes.
//
// Why: with Cache Components, Next.js doesn't throw a page away when you
// leave it; it keeps it hidden in the background (React's <Activity>) and
// shows it again when you come back. Its effects are cleaned up on the way
// out and run again on the way back. A box that was open when you left was
// still open in the hidden page, so coming back ran showModal() a second
// time on an already-open box, and the browser refused ("The dialog is
// already open as a non-modal dialog"), crashing the page. Found Dec 1 while
// testing Lists (open a list's Delete box, leave, come back).
//
// The rules here:
//   1. Opening never fails: an open box is left alone, and a box that's
//      somehow open but not as a pop-up is closed first, then opened properly.
//   2. Leaving (the page is hidden, or the box is removed) closes the box,
//      so nothing is left open in the background. Its onClose then runs as
//      usual, so the screen forgets it was open, the same as pressing Escape.
//   3. A close event that arrives after the box was opened again is ignored
//      (React's development mode opens, closes and re-opens every box once
//      on purpose, to catch exactly this kind of bug).

// Opens a box as a pop-up, never throwing.
export function openModal(dialog: HTMLDialogElement) {
  if (dialog.open && !dialog.matches(":modal")) dialog.close(); // open, but not as a pop-up
  if (!dialog.open) dialog.showModal();
}

// Closes the box when the page hides it or it's removed (a layout effect, so
// this happens before the page is hidden, with no flash).
export function closeOnLeave(dialog: HTMLDialogElement) {
  return () => {
    if (dialog.open) dialog.close();
  };
}

// For a box that only needs opening when it appears: opens it, and closes it
// when it goes. (The task sheet does its own, as it also focuses a box.)
export function useModalDialog(ref: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    openModal(dialog);
    return closeOnLeave(dialog);
  }, [ref]);
}

// True when a close event is out of date: the box has been opened again
// since (rule 3). onClose handlers start with: if (reopened(e)) return;
export function reopened(e: SyntheticEvent<HTMLDialogElement>): boolean {
  return e.currentTarget.open;
}
