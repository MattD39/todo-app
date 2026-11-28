"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { WHEEL_HOURS, WHEEL_MINUTES, formatClock, fromWheel, toWheel } from "@/lib/clock";
import { input } from "./form-styles";

// A time box that opens a floating bubble with a three-column wheel (hour
// 1–12, minutes in 5-minute steps, AM/PM), styled after the iPhone's own time
// pop-up. Used in Settings → Notifications (Summary time, quiet hours).
// Why our own: the iPhone's built-in time wheel ignores 5-minute steps.
//
// Saving (chosen with the user):
//   - spinning never saves;
//   - ✓ (or Enter) saves the time shown;
//   - a tap or click anywhere outside the bubble also saves it (and that tap
//     only closes the bubble; it doesn't also press what was underneath);
//   - Close (or Escape) puts the time back as it was and saves nothing.

const ROW = 40; // height of one row, px
const VISIBLE = 5; // rows visible in a column
const PAD = ((VISIBLE - 1) / 2) * ROW; // space above the first row so it can sit in the middle
const COPIES = 9; // a wrapping column repeats its items, so it can spin round and round
const BUBBLE_WIDTH = 288;

// How many wheels are open, so the Settings sheet doesn't also close on Escape.
let openWheels = 0;
export function isTimeWheelOpen() {
  return openWheels > 0;
}

export function TimeWheelField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string; // "HH:MM", 24-hour
  onChange: (time: string) => void; // called only when you save a different time
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  return (
    <div className="flex flex-col gap-[5px] text-[0.8rem] font-bold text-muted">
      <span id={`${id}-label`}>{label}</span>
      <button
        ref={boxRef}
        type="button"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`${input} min-h-[46px] text-left`}
      >
        <span id={`${id}-value`}>{formatClock(value)}</span>
      </button>
      {open && (
        <TimeWheelBubble
          label={label}
          value={value}
          anchor={boxRef}
          onDone={(time) => {
            setOpen(false);
            boxRef.current?.focus({ preventScroll: true });
            if (time !== null && time !== value) onChange(time);
          }}
        />
      )}
    </div>
  );
}

function TimeWheelBubble({
  label,
  value,
  anchor,
  onDone,
}: {
  label: string;
  value: string;
  anchor: React.RefObject<HTMLButtonElement | null>;
  onDone: (time: string | null) => void; // null = Close: nothing saved
}) {
  const start = toWheel(value);
  const [hourIndex, setHourIndex] = useState(WHEEL_HOURS.indexOf(start.hour as (typeof WHEEL_HOURS)[number]));
  const [minuteIndex, setMinuteIndex] = useState(WHEEL_MINUTES.indexOf(start.minute as (typeof WHEEL_MINUTES)[number]));
  const [pmIndex, setPmIndex] = useState(start.pm ? 1 : 0);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const hourRef = useRef<HTMLDivElement>(null);
  const minuteRef = useRef<HTMLDivElement>(null);
  const pmRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  // Inside the Settings sheet's <dialog> (which sits above the page), so the
  // bubble isn't moved by the sheet sliding and isn't caught by its swipe.
  const [host] = useState(() => anchor.current?.closest("dialog") ?? document.body);

  // The time in the middle row right now. Read from where each column has
  // actually scrolled to, so tapping ✓ the instant after a spin (before the
  // column has finished settling) still saves exactly what you see.
  const shown = () =>
    fromWheel({
      hour: WHEEL_HOURS[rowNow(hourRef.current, WHEEL_HOURS.length) ?? hourIndex],
      minute: WHEEL_MINUTES[rowNow(minuteRef.current, WHEEL_MINUTES.length) ?? minuteIndex],
      pm: (rowNow(pmRef.current, 2) ?? pmIndex) === 1,
    });
  // Always the latest, for the Escape / Enter listener below.
  const doneRef = useRef({ save: () => onDone(shown()), cancel: () => onDone(null) });
  useEffect(() => {
    doneRef.current = { save: () => onDone(shown()), cancel: () => onDone(null) };
  });

  // Count this wheel as open (see isTimeWheelOpen), and handle Escape before
  // the Settings sheet does.
  useEffect(() => {
    openWheels++;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        doneRef.current.cancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      openWheels--;
    };
  }, []);

  // Place the bubble below the box, or above it if there isn't room, and
  // never off the screen.
  useLayoutEffect(() => {
    function place() {
      const box = anchor.current?.getBoundingClientRect();
      const bubble = bubbleRef.current;
      if (!box || !bubble) return;
      const viewHeight = window.visualViewport?.height ?? window.innerHeight;
      const viewWidth = document.documentElement.clientWidth;
      const height = bubble.offsetHeight;
      const below = box.bottom + 8;
      const top =
        below + height <= viewHeight - 8 ? below : Math.max(8, Math.min(box.top - 8 - height, viewHeight - height - 8));
      const left = Math.max(12, Math.min(box.left, viewWidth - BUBBLE_WIDTH - 12));
      setPosition({ top, left });
    }
    place();
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [anchor]);

  useEffect(() => {
    hourRef.current?.focus({ preventScroll: true });
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      doneRef.current.save();
    }
  }

  return createPortal(
    <>
      {/* Anywhere outside the bubble: saves the time shown. */}
      <div aria-hidden className="fixed inset-0 z-40 bg-[rgba(10,16,12,.12)]" onClick={() => doneRef.current.save()} />
      <div
        ref={bubbleRef}
        role="dialog"
        aria-label={label}
        onKeyDown={onKeyDown}
        style={{ top: position?.top ?? -9999, left: position?.left ?? 0, width: BUBBLE_WIDTH }}
        className="fixed z-50 rounded-[22px] border border-line bg-surface text-ink shadow-[0_12px_40px_rgba(0,0,0,.28)]"
      >
        <div className="relative flex justify-center gap-1 px-3 pt-3">
          {/* The highlighted band across the middle row. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-3 rounded-[10px] bg-sunk"
            style={{ top: 12 + PAD, height: ROW }}
          />
          <WheelColumn
            ref={hourRef}
            label="Hour"
            items={WHEEL_HOURS.map(String)}
            index={hourIndex}
            onIndexChange={setHourIndex}
            wraps
          />
          <WheelColumn
            ref={minuteRef}
            label="Minutes"
            items={WHEEL_MINUTES.map((m) => String(m).padStart(2, "0"))}
            index={minuteIndex}
            onIndexChange={setMinuteIndex}
            wraps
          />
          <WheelColumn
            ref={pmRef}
            label="AM or PM"
            items={["AM", "PM"]}
            index={pmIndex}
            onIndexChange={setPmIndex}
            wraps={false}
          />
        </div>
        <div className="flex items-center justify-between px-3 pt-1 pb-3">
          <button
            type="button"
            onClick={() => doneRef.current.cancel()}
            className="rounded-full bg-sunk px-4 py-2 text-[0.95rem] font-bold text-ink"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => doneRef.current.save()}
            aria-label="Save time"
            className="grid size-10 place-items-center rounded-full bg-accent text-accent-ink"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="3">
              <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
    </>,
    host,
  );
}

// Which item a column's middle row shows right now (null if it isn't there).
function rowNow(el: HTMLElement | null, count: number): number | null {
  if (!el) return null;
  const row = Math.max(0, Math.round(el.scrollTop / ROW));
  return row % count;
}

// One spinning column. It scrolls like any list, and "snaps" so a row always
// lands in the middle. A wrapping column repeats its items and, once it stops
// near either end, quietly jumps back to the same item in the middle copy, so
// it seems to go round forever.
function WheelColumn({
  ref,
  label,
  items,
  index,
  onIndexChange,
  wraps,
}: {
  ref?: React.Ref<HTMLDivElement>;
  label: string;
  items: string[];
  index: number;
  onIndexChange: (index: number) => void;
  wraps: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const count = items.length;
  const copies = wraps ? COPIES : 1;
  const middle = wraps ? Math.floor(COPIES / 2) * count : 0;
  const rows = Array.from({ length: count * copies }, (_, row) => row);
  // The row in the middle right now (updates while spinning, for the bold text).
  const [centre, setCentre] = useState(middle + index);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Mouse dragging (computer only): where the press started, and whether it
  // has moved far enough to count as a drag rather than a click.
  const drag = useRef<{ startY: number; startTop: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  // The row a mouse-wheel step is heading to, so quick notches add up
  // (two notches = two rows) even while the first slide is still moving.
  const aimRow = useRef<number | null>(null);

  // One mouse-wheel notch = one row. Added by hand because the page must not
  // also scroll, and React's own wheel listener isn't allowed to stop that.
  // Trackpads send many small movements instead of notches; those are left to
  // scroll (and snap) as normal, so a swipe can still move several rows.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const isNotch = e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || Math.abs(e.deltaY) >= 50;
      if (!isNotch || e.deltaY === 0) return;
      e.preventDefault();
      const from = aimRow.current ?? Math.round(el.scrollTop / ROW);
      const row = Math.min(el.children.length - 1, Math.max(0, from + Math.sign(e.deltaY)));
      aimRow.current = row;
      el.scrollTo({ top: row * ROW, behavior: "smooth" });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Start on the chosen item, without any animation.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = (middle + index) * ROW;
    // Only when the column first appears: later changes come from spinning it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const row = Math.round(el.scrollTop / ROW);
    setCentre(row);
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => settle(el), 120);
  }

  function settle(el: HTMLDivElement) {
    const row = Math.min(rows.length - 1, Math.max(0, Math.round(el.scrollTop / ROW)));
    const item = row % count;
    aimRow.current = null;
    onIndexChange(item);
    if (wraps && (row < count * 2 || row >= count * (copies - 2))) {
      el.scrollTop = (middle + item) * ROW; // same item, middle copy
      setCentre(middle + item);
    }
  }

  function goTo(row: number) {
    scrollRef.current?.scrollTo({ top: row * ROW, behavior: "smooth" });
  }

  // Click-and-drag with the mouse, like dragging a list (computer only:
  // fingers on iPhone already scroll the column natively). Snapping is paused
  // while dragging, so the column follows the mouse smoothly; on release it
  // slides to the nearest row.
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = e.currentTarget;
    e.preventDefault(); // no text selection
    el.focus({ preventScroll: true });
    drag.current = { startY: e.clientY, startTop: el.scrollTop, moved: false };
    // A closed hand while the button is held, wherever the mouse goes (set on
    // the whole page too, for when it leaves the column). Put back on
    // release, even if that happens outside the bubble or the window.
    el.style.cursor = "grabbing";
    document.documentElement.style.cursor = "grabbing";
    const release = () => {
      el.style.cursor = "";
      document.documentElement.style.cursor = "";
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("blur", release);
    };
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("blur", release);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dy) < 4) return; // a tiny wobble is still a click
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.style.scrollSnapType = "none";
      // Only now take over the mouse (so the drag keeps working even outside
      // the column). Not on the press itself: that would send a plain
      // click to the column instead of the row clicked.
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    e.currentTarget.scrollTop = d.startTop - dy;
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const el = e.currentTarget;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (!d.moved) return; // a plain click: the row's own click handles it
    // The click that follows a drag must not jump to a row.
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 0);
    el.style.scrollSnapType = "";
    goTo(Math.min(el.children.length - 1, Math.max(0, Math.round(el.scrollTop / ROW))));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const row = Math.round((scrollRef.current?.scrollTop ?? 0) / ROW) + (e.key === "ArrowDown" ? 1 : -1);
      if (row >= 0 && row < rows.length) goTo(row);
    }
  }

  return (
    <div
      ref={(el) => {
        scrollRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      role="spinbutton"
      aria-label={label}
      aria-valuetext={items[index]}
      tabIndex={0}
      onScroll={onScroll}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={(e) => {
        // A drag ends with a "click" too: keep it from reaching the bubble or
        // anything else, so it never counts as a tap outside or saves.
        if (justDragged.current) e.stopPropagation();
      }}
      className="relative w-[76px] cursor-grab snap-y snap-mandatory overflow-y-scroll overscroll-contain rounded-[10px] [scrollbar-width:none] [touch-action:pan-y] focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-scrollbar]:hidden"
      style={{
        height: ROW * VISIBLE,
        paddingBlock: PAD,
        maskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 70%, transparent)",
        WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 70%, transparent)",
      }}
    >
      {rows.map((row) => (
        <div
          key={row}
          aria-hidden
          onClick={() => {
            if (!justDragged.current) goTo(row);
          }}
          className={`flex snap-center items-center justify-center text-[1.3rem] tabular-nums select-none ${
            row === centre ? "font-semibold text-ink" : "font-normal text-muted"
          }`}
          style={{ height: ROW }}
        >
          {items[row % count]}
        </div>
      ))}
    </div>
  );
}
