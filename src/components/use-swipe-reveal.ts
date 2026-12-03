"use client";

import { useEffect, useRef, useState } from "react";

// The swipe-left gesture behind a row's red Delete button, shared by task rows
// (swipe-row.tsx) and list items (lists.tsx). Moved here unchanged from
// swipe-row.tsx in Lists step 2c-3, so both kinds of row behave the same.
//
// Telling a swipe from a scroll or a tap: nothing happens until your finger
// (or mouse) has moved a little. Mostly sideways → it's a swipe; mostly up or
// down → the page scrolls as normal and the row ignores it. After a swipe,
// the tap that ends it is swallowed, so it can't open or tick anything.
// Tapping an open row, or anywhere outside it, closes it.
//
// `disabled` (a task row in edit mode): no swiping, and a half-open row closes.

export const DELETE_WIDTH = 88; // px: the Delete button's width when fully out
const DECIDE_AFTER = 8; // px of movement before deciding swipe vs scroll

export function useSwipeReveal(disabled = false) {
  const [offset, setOffset] = useState(0); // 0 = closed, -DELETE_WIDTH = open
  const [dragging, setDragging] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const gesture = useRef({ x: 0, y: 0, from: 0, mode: "none" as "none" | "undecided" | "swipe" | "scroll" });
  const offsetRef = useRef(0);
  const swipedRef = useRef(false); // a swipe just ended: swallow the click that follows
  const open = offset !== 0 && !dragging;

  function move(to: number) {
    offsetRef.current = to;
    setOffset(to);
  }

  // Tapping anywhere outside the row closes it.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!rowRef.current?.contains(e.target as Node)) move(0);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open]);

  // Becoming disabled (entering edit mode) closes a half-open swipe, so the
  // row is closed again afterwards. (State is reset while rendering, the refs
  // after.)
  const [wasDisabled, setWasDisabled] = useState(disabled);
  if (disabled !== wasDisabled) {
    setWasDisabled(disabled);
    if (disabled) {
      setDragging(false);
      setOffset(0);
    }
  }
  useEffect(() => {
    if (!disabled) return;
    gesture.current.mode = "none";
    offsetRef.current = 0;
  }, [disabled]);

  function onPointerDown(e: React.PointerEvent) {
    if (disabled) return; // no swiping in edit mode
    if (e.button !== 0) return; // left mouse button or a finger only
    swipedRef.current = false;
    gesture.current = { x: e.clientX, y: e.clientY, from: offsetRef.current, mode: "undecided" };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (g.mode === "none" || g.mode === "scroll") return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.mode === "undecided") {
      if (Math.abs(dx) < DECIDE_AFTER && Math.abs(dy) < DECIDE_AFTER) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        g.mode = "scroll"; // up/down: leave it to the page
        return;
      }
      g.mode = "swipe";
      swipedRef.current = true;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId); // keep following even off the row
    }
    e.preventDefault(); // no text selection while dragging with a mouse
    // Follows your finger; a little stretch past the button, never to the right.
    move(Math.min(0, Math.max(-DELETE_WIDTH * 1.25, g.from + dx)));
  }

  function onPointerEnd() {
    const g = gesture.current;
    if (g.mode === "swipe") {
      setDragging(false);
      // Past halfway: stays open. Otherwise it springs back.
      move(offsetRef.current < -DELETE_WIDTH / 2 ? -DELETE_WIDTH : 0);
    }
    g.mode = "none";
  }

  // Runs before the row's own buttons (tick box, open task) see the click.
  function onClickCapture(e: React.MouseEvent) {
    if (swipedRef.current || offsetRef.current !== 0) {
      e.preventDefault();
      e.stopPropagation();
      if (!swipedRef.current) move(0); // tapping an open row closes it
      swipedRef.current = false;
    }
  }

  return {
    offset,
    dragging,
    open,
    rowRef,
    close: () => move(0),
    // A press-and-hold drag took over this touch (Lists step 3c): stop
    // watching it, so the finger moving sideways while dragging can't turn
    // into a swipe. (A swipe can't have started yet: the hold is cancelled
    // as soon as the finger moves, before a swipe is decided.)
    stopWatching: () => {
      if (gesture.current.mode !== "swipe") gesture.current.mode = "none";
    },
    // Spread onto the part of the row that moves: <div {...handlers}>.
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onClickCapture,
    },
  };
}
