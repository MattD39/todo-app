"use client";

// Stops the iPhone's own press-and-hold (text selection) while a finger is on
// a list row (Lists step 3c fix).
//
// Why: holding still for about half a second makes Safari start selecting
// the nearest text: the magnifier, a blue highlight, then a Copy / Translate
// bubble when the finger lifts. Our drag lifts a row at 300 ms, but that
// doesn't cancel Safari's hold. Making only the rows unselectable wasn't
// enough: Safari then picked the lifted copy under the finger (drawn outside
// the list) or the nearest other text, like the list's title.
//
// So from the moment a finger touches a row until just after it lifts, the
// whole page is marked <html data-row-hold>, which makes everything except
// text boxes unselectable, with no Copy menu (globals.css). When the finger
// lifts, any selection that slipped through anyway is cleared. Afterwards
// everything is back to normal, so the Add box and Chat keep double-tap
// word select.

const AFTER_LIFT_MS = 350; // keep it on a moment after lifting: Safari finishes its hold on lift

let endTimer: ReturnType<typeof setTimeout> | undefined;
let watching = false;

// Call when a finger touches a list row.
export function startHoldGuard() {
  const root = document.documentElement;
  clearTimeout(endTimer);
  root.dataset.rowHold = "";
  if (watching) return;
  watching = true;
  const lifted = (e: TouchEvent) => {
    if (e.touches.length > 0) return; // another finger is still down
    document.removeEventListener("touchend", lifted, true);
    document.removeEventListener("touchcancel", lifted, true);
    watching = false;
    clearStraySelection();
    endTimer = setTimeout(() => {
      clearStraySelection();
      delete root.dataset.rowHold;
    }, AFTER_LIFT_MS);
  };
  document.addEventListener("touchend", lifted, true);
  document.addEventListener("touchcancel", lifted, true);
}

// Removes a selection on the page, but never touches typing in a text box
// (its cursor or selected words).
function clearStraySelection() {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) selection.removeAllRanges();
}
