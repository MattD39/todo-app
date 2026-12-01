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

    const fit = () => {
      // Pinch-zoomed in: leave the normal full-screen size alone.
      if (Math.abs(view.scale - 1) > 0.01) {
        el.style.height = "";
        el.style.top = "";
        delete root.dataset.keyboard;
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
      if (fullHeight - view.height > 100) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;
    };

    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
      el.style.height = "";
      el.style.top = "";
      delete root.dataset.keyboard;
    };
  }, [ref]);
}
