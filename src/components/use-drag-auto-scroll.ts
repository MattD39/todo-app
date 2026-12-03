"use client";

import { useEffect } from "react";

// While a list item is being dragged (step 3b), scrolls the list when the
// pointer is near the top or bottom of the part of the list you can see, so
// an item can be dragged further than the screen shows.
//
// Why our own, not dnd-kit's: the list scrolls inside the Lists box
// (lists-frame.tsx, marked data-scroll-frame), but its top is covered by the
// pinned header (title and Add box) and its bottom by the tab bar. dnd-kit's
// scrolling only knows the box's edges, so it would start scrolling while
// you're still over the first items you can see. Here the zones start just
// under the header and just above the tab bar (or the box's bottom, when the
// keyboard hides the tab bar). Going over the header or tab bar scrolls at
// full speed.
//
// Keyboard dragging scrolls by itself (dnd-kit moves the item into view), so
// this only follows the mouse or a finger (press and hold, step 3c). A finger
// is followed through touch events too: while dragging, the touch moves are
// stopped from scrolling the page, and some browsers then stop sending
// pointer moves for it.

const ZONE = 56; // px: how close to an edge scrolling starts
const MAX_SPEED = 14; // px per frame, right at the edge or past it

export function useDragAutoScroll(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let pointerY: number | null = null; // null until the pointer moves
    let frameId = 0;

    const onMove = (e: PointerEvent) => {
      pointerY = e.clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) pointerY = e.touches[0].clientY;
    };

    const step = () => {
      frameId = requestAnimationFrame(step);
      const box = document.querySelector<HTMLElement>("[data-scroll-frame]");
      if (!box || pointerY === null) return;
      const boxRect = box.getBoundingClientRect();
      // The header and tab bar of the screen showing now (screens you've left
      // stay in the page, hidden; hidden ones have no size).
      const header = visible(box.querySelectorAll("header"));
      const tabBar = visible(box.querySelectorAll("[data-tab-bar]"));
      const top = header ? header.getBoundingClientRect().bottom : boxRect.top;
      const bottom = tabBar ? tabBar.getBoundingClientRect().top : boxRect.bottom;
      let speed = 0;
      if (pointerY < top + ZONE) speed = -MAX_SPEED * Math.min(1, (top + ZONE - pointerY) / ZONE);
      else if (pointerY > bottom - ZONE) speed = MAX_SPEED * Math.min(1, (pointerY - (bottom - ZONE)) / ZONE);
      if (speed !== 0) box.scrollTop += speed;
    };

    document.addEventListener("pointermove", onMove);
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    frameId = requestAnimationFrame(step);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("touchmove", onTouchMove);
      cancelAnimationFrame(frameId);
    };
  }, [active]);
}

function visible(elements: NodeListOf<Element>): Element | undefined {
  return [...elements].find((el) => el.getClientRects().length > 0);
}
