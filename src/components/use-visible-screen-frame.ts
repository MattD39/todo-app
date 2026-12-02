"use client";

import { useEffect, type RefObject } from "react";

// Keeps a fixed screen-sized box matched to the part of the screen you can
// actually see, and marks when the iPhone keyboard is up. Used by Chat
// (chat-frame.tsx) and the Lists screens (lists-frame.tsx). Moved here
// unchanged from chat-frame.tsx in Lists step 2c (keyboard fix).
//
// Why: on iPhone the keyboard slides over the page without making it smaller,
// and while it's up the phone slides your view up and down over the page.
// Anything pinned to the page's top or bottom (the header, the tab bar) then
// ends up in the wrong place: cut off at the top, or floating mid-screen.
// Instead, the box always matches what you can see, so the keyboard just
// makes it shorter, and only the content inside it scrolls.
//
// While the keyboard is up, <html data-keyboard="open"> is set, which hides
// the tab bar and moves the message at the bottom (see globals.css).
//
// Also while the keyboard is up, a drag may only move something that can
// actually scroll (see lockDragsToScrollAreas below). Otherwise the phone
// slides your view over the part the keyboard covers, the box chases it, and
// dragging feels jumpy (found Dec 1 with a short chat and a short list).
export function useVisibleScreenFrame(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    const el = ref.current;
    const root = document.documentElement;
    if (!view || !el) return;

    // The visible height with no keyboard: the tallest it's been since the
    // screen last changed width (turning the phone resets it). We can't
    // compare with window.innerHeight instead: on iPhone that shrinks along
    // with the keyboard, so the difference is always about 0.
    let fullHeight = 0;
    let lastWidth = 0;
    let unlockDrags: (() => void) | null = null;
    const setKeyboard = (open: boolean) => {
      if (open) {
        root.dataset.keyboard = "open";
        unlockDrags ??= lockDragsToScrollAreas();
      } else {
        delete root.dataset.keyboard;
        unlockDrags?.();
        unlockDrags = null;
      }
    };

    const fit = () => {
      // Pinch-zoomed in: leave the normal full-screen size alone.
      if (Math.abs(view.scale - 1) > 0.01) {
        el.style.height = "";
        el.style.top = "";
        setKeyboard(false);
        return;
      }
      if (view.width !== lastWidth) {
        lastWidth = view.width;
        fullHeight = 0;
      }
      fullHeight = Math.max(fullHeight, view.height);

      // Always match the part of the screen you can see, and follow it when
      // the iPhone shifts it to show the box you're typing in. (The task
      // editor's sheet does the same, see use-fit-visible-screen.ts.)
      el.style.height = `${view.height}px`;
      el.style.top = `${view.offsetTop}px`;

      // Over 100px shorter than usual means a keyboard (not just a toolbar).
      setKeyboard(fullHeight - view.height > 100);
    };

    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
      el.style.height = "";
      el.style.top = "";
      setKeyboard(false);
    };
  }, [ref]);
}

// While the keyboard is up: a finger drag may only move something that can
// still scroll that way (a long chat's messages, a long list, a sheet). A
// drag anywhere else, or past the top or bottom edge of a scroll area, is
// stopped, so the page itself never slides. Only drags: taps (Send, the tabs,
// ticking an item) never move, so they're untouched. Left alone too: drags
// that start in a text box (placing the cursor, selecting text), sideways
// drags (swiping an item to delete it), and two-finger pinches.
// Returns a function that removes the lock.
function lockDragsToScrollAreas(): () => void {
  let lastY = 0;
  let sideways: boolean | null = null; // decided on the first move of each drag
  let startX = 0;
  let startY = 0;

  const onStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    startX = lastX(e);
    startY = lastY = e.touches[0].clientY;
    sideways = null;
  };

  const onMove = (e: TouchEvent) => {
    if (e.touches.length !== 1 || !e.cancelable) return; // pinch, or already scrolling
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest("input, textarea, select, [contenteditable]")) return;
    const y = e.touches[0].clientY;
    const dy = y - lastY;
    lastY = y;
    if (sideways === null) sideways = Math.abs(lastX(e) - startX) > Math.abs(y - startY);
    if (sideways) return;
    if (dy === 0) return;
    if (!canScroll(target, dy)) e.preventDefault();
  };

  // passive: false, so the move can be stopped.
  document.addEventListener("touchstart", onStart, { passive: true });
  document.addEventListener("touchmove", onMove, { passive: false });
  return () => {
    document.removeEventListener("touchstart", onStart);
    document.removeEventListener("touchmove", onMove);
  };
}

function lastX(e: TouchEvent) {
  return e.touches[0].clientX;
}

// Is there something under the finger that can still scroll for this drag?
// Finger moving down (dy > 0) shows what's above, so it needs room above;
// moving up needs room below.
function canScroll(from: Element | null, dy: number): boolean {
  for (let el = from; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
    const overflow = getComputedStyle(el).overflowY;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    const roomAbove = el.scrollTop > 0;
    const roomBelow = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    if (dy > 0 ? roomAbove : roomBelow) return true;
  }
  return false;
}
