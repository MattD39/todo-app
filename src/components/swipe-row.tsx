"use client";

import { useEffect, useState } from "react";
import { swipeDelete, undoSwipeDelete } from "@/app/task-actions";
import { useToast } from "./task-editor";
import { useEditMode } from "./edit-mode";
import { DELETE_WIDTH, useSwipeReveal } from "./use-swipe-reveal";

// A task row you can swipe left to reveal a red Delete button, like the
// iPhone's own apps. Swiping back right, tapping the row or tapping anywhere
// else closes it. Deleting shows "Deleted · Undo" for a few seconds.
//
// The row's text never slides left: the Delete button slides in over the
// row's right side instead, and once it's fully out the text makes room and
// wraps, so the start of a task's name always shows (no deleting the wrong
// task because "Test 1" read as "1").
//
// Telling a swipe from a scroll or a tap: nothing happens until your finger
// (or mouse) has moved a little. Mostly sideways → it's a swipe; mostly up or
// down → the page scrolls as normal and the row ignores it. After a swipe,
// the tap that ends it is swallowed, so it can't open or tick the task.
// (The gesture itself lives in use-swipe-reveal.ts, shared with list items.)
//
// Edit mode (see edit-mode.tsx): the tick box folds away and a select circle
// takes the Delete button's place. Tapping anywhere on the row selects it;
// its tick box and title can't be tapped, and it can't be swiped.

type Target = { taskId: string } | { completionId: string };

export function SwipeRow({
  target,
  label,
  className,
  rowId,
  children,
}: {
  target: Target; // a whole task, or one tick of a repeating task
  label: string; // the task's title, read out by screen readers in edit mode
  rowId?: string; // marks the row for the glow after adding a task (added-glow.ts)
  className: string; // the row's own look (padding, overdue colour)
  children: React.ReactNode;
}) {
  const toast = useToast();
  const edit = useEditMode();
  const editing = edit?.editing ?? false;
  const key = "taskId" in target ? `task:${target.taskId}` : `tick:${target.completionId}`;
  const selected = edit?.selected.has(key) ?? false;
  const register = edit?.register;
  const { offset, dragging, open, rowRef, close, handlers } = useSwipeReveal(editing);
  const [gone, setGone] = useState(false); // hidden straight away while it's deleted

  // Tells edit mode this row is on the screen (and when it goes away).
  useEffect(() => register?.(key), [register, key]);

  async function remove() {
    setGone(true);
    const result = await swipeDelete(target);
    if (result.error || !result.value) {
      setGone(false);
      close();
      toast(result.error ?? "Couldn't delete. Try again.");
      return;
    }
    const copy = result.value;
    // The row is already gone from the list (the page refreshed). Undo puts
    // the copy back and the page refreshes again to show it.
    toast("Deleted", {
      label: "Undo",
      onClick: async () => {
        const undo = await undoSwipeDelete(copy);
        if (undo.error) toast(undo.error);
      },
    });
  }

  // Edit mode: a tap anywhere on the row selects or unselects it. Caught on
  // the way down, so the tick box and the title never see it.
  function onEditClickCapture(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    edit?.toggle(key);
  }

  function onEditKeyDown(e: React.KeyboardEvent) {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault(); // Space would scroll the page; Enter would add a task
    edit?.toggle(key);
  }

  if (gone) return null;

  const reveal = -offset; // how much of the Delete button shows (px)
  const roomOnRight = editing || open; // the button or circle is fully showing

  return (
    <li
      ref={rowRef}
      // Keyboard focus in edit mode: a 2px ring drawn inside the row, on top
      // of everything in it (the row clips the browser's own outline down to a
      // thin line along the top). Only for Tab focus, not clicks.
      className="relative overflow-hidden border-t border-line outline-none first:border-t-0 focus-visible:after:pointer-events-none focus-visible:after:absolute focus-visible:after:inset-[0.1875rem] focus-visible:after:z-[2] focus-visible:after:rounded-[10px] focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]"
      {...(editing && {
        role: "checkbox",
        "aria-checked": selected,
        "aria-label": label,
        tabIndex: 0,
        onClickCapture: onEditClickCapture,
        onKeyDown: onEditKeyDown,
      })}
    >
      <div
        // In edit mode the tick box and title are out of reach: no tapping,
        // no Tab, not read out separately (the row itself is the checkbox).
        inert={editing}
        // The tick box folds away in edit mode (see TaskRow in task-list.tsx).
        data-editing={editing}
        // The glow goes on this part (the text), so it stays under the red
        // Delete button, which sits on top of it.
        data-task-row={rowId}
        {...handlers}
        // pan-y: up/down still scrolls the page; sideways comes to us.
        className={`group/row relative flex touch-pan-y items-start gap-3 bg-surface ${
          dragging || editing ? "select-none" : ""
        } ${className}`}
        style={{
          // Set here so it beats the row's own colour (e.g. an overdue row's).
          ...(selected && { backgroundColor: "var(--accent-soft)" }),
          // The text never moves left, so a name's start always shows. When
          // the Delete button or select circle is fully showing, the text makes
          // room for it on the right and wraps onto more lines instead.
          ...(roomOnRight && { paddingRight: `calc(${DELETE_WIDTH}px + 0.875rem)` }),
          transition: "padding-right 0.2s ease-out, background-color 0.2s",
        }}
      >
        {children}
      </div>
      {/* On top of the row's right side; slides in from the right edge. */}
      {editing ? (
        <span
          aria-hidden
          className="absolute inset-y-0 right-0 z-[1] flex items-center justify-center"
          style={{ width: DELETE_WIDTH }}
        >
          <span
            className={`grid size-[1.625rem] place-items-center rounded-full border-2 text-[0.9rem] font-bold ${
              selected ? "border-accent bg-accent text-accent-ink" : "border-muted bg-surface"
            }`}
          >
            {selected ? "✓" : ""}
          </span>
        </span>
      ) : (
        <button
          type="button"
          onClick={remove}
          tabIndex={open ? 0 : -1}
          aria-hidden={!open}
          className="absolute inset-y-0 right-0 z-[1] flex items-center justify-center overflow-hidden bg-high font-bold whitespace-nowrap text-white"
          style={{ width: reveal, transition: dragging ? "none" : "width 0.2s ease-out" }}
        >
          Delete
        </button>
      )}
    </li>
  );
}
