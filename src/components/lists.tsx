"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useId, useOptimistic, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToVerticalAxis, restrictToWindowEdges } from "@dnd-kit/modifiers";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  addItemAction,
  clearTickedAction,
  createListAction,
  deleteItemAction,
  deleteListAction,
  moveItemAction,
  renameListAction,
  restoreItemsAction,
  restoreListAction,
  retickItemsAction,
  setItemTickedAction,
  untickAllAction,
  type ListActionResult,
} from "@/app/list-actions";
import type { ItemDTO, ListDetail, ListSummary } from "@/lib/lists";
import { leftLabel, MAX_ITEM_TEXT, MAX_LIST_NAME, moveAfter, sortItems } from "@/lib/list-rules";
import { showListItem } from "./added-glow";
import { ConfirmDialog } from "./confirm-dialog";
import { fieldLabel, input } from "./form-styles";
import { Status } from "./status";
import { useToast } from "./toast";
import { useBackdropClose } from "./use-backdrop-close";
import { reopened, useModalDialog } from "./use-modal-dialog";
import { DELETE_WIDTH, useSwipeReveal } from "./use-swipe-reveal";
import { useDragAutoScroll } from "./use-drag-auto-scroll";
import { startHoldGuard } from "./hold-guard";

// The Lists screens' interactive parts (Feature 2, steps 2b and 2c):
//   • ListsOverview — the Lists screen: New list + a row per list
//   • ListPage      — the top of a list's page, pinned in the header:
//                     ← Lists, ⋯ (Rename, Delete list) and the Add box
//   • ItemList      — the list's items, scrolling under the header
//   • NameDialog    — the small box for a new list's name, or a new name

// A list's address (or the Lists screen's), keeping the category chips that
// were on, so they're still on back on the task screens.
function listsHref(picked: string[], id?: string) {
  const path = id ? `/lists/${id}` : "/lists";
  const params = new URLSearchParams();
  for (const name of picked) params.append("cat", name);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

const linkClass = "font-bold text-accent underline-offset-2 hover:underline";

// ─── The Lists screen ────────────────────────────────────────────────────────

export function ListsOverview({ lists, picked }: { lists: ListSummary[]; picked: string[] }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setCreating(true)}
        className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface p-3 font-bold text-accent"
      >
        <span aria-hidden>+</span> New list
      </button>

      {lists.length === 0 ? (
        <Status>
          No lists yet. Tap <b>New list</b> to make one, like Groceries or Packing.
        </Status>
      ) : (
        <ul className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
          {lists.map((list) => (
            <li key={list.id} className="border-b border-line last:border-b-0">
              <Link
                href={listsHref(picked, list.id)}
                className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-3! focus-visible:rounded-[10px] focus-visible:outline-accent"
              >
                <span className="min-w-0 flex-1 font-bold break-words">{list.name}</span>
                <span className="text-[0.9rem] whitespace-nowrap text-muted">{leftLabel(list.left)}</span>
                <span aria-hidden className="text-muted">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <NameDialog
          title="New list"
          submitLabel="Create"
          initial=""
          picked={picked}
          save={(name) => createListAction(name)}
          onSaved={(made) => router.push(listsHref(picked, made.id))}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

// ─── A list's own page ───────────────────────────────────────────────────────

export function ListPage({ list, picked }: { list: ListDetail | null; picked: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<"menu" | "rename" | "delete" | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    if (!list || deleting) return;
    setDeleting(true);
    const result = await deleteListAction(list.id);
    if (result.error || !result.value) {
      setDeleting(false);
      setOpen(null);
      toast(result.error ?? "Couldn't delete the list. Try again.");
      return;
    }
    const copy = result.value;
    // Forget the Delete box before leaving: Next.js keeps this page in the
    // background, and it shouldn't still be open if you come back (after Undo).
    setOpen(null);
    setDeleting(false);
    router.replace(listsHref(picked));
    // The toast lives in the Lists layout, so it stays while the screen
    // changes. Undo puts the list and every item back as they were.
    toast(`Deleted ${copy.name}`, {
      label: "Undo",
      onClick: async () => {
        const undo = await restoreListAction(copy);
        toast(undo.error ?? `${copy.name} is back`);
      },
    });
  }

  return (
    <>
      <div className="-my-1 flex items-center justify-between gap-3">
        <Link href={listsHref(picked)} className={`-ml-2 inline-block rounded-lg px-2 py-2 ${linkClass}`}>
          ← Lists
        </Link>
        {list && (
          <button
            type="button"
            onClick={() => setOpen("menu")}
            aria-label={`More for ${list.name}`}
            aria-haspopup="dialog"
            className="flex size-11 items-center justify-center rounded-full text-[1.4rem] leading-none text-muted hover:bg-surface hover:text-ink"
          >
            <span aria-hidden>⋯</span>
          </button>
        )}
      </div>

      {list && <AddItemBox listId={list.id} />}

      {list && open === "menu" && (
        <MenuDialog
          title={list.name}
          onRename={() => setOpen("rename")}
          onDelete={() => setOpen("delete")}
          onClose={() => setOpen(null)}
        />
      )}
      {list && open === "rename" && (
        <NameDialog
          title="Rename list"
          submitLabel="Save"
          initial={list.name}
          picked={picked}
          save={(name) => renameListAction(list.id, name)}
          onSaved={() => toast("Renamed")}
          onClose={() => setOpen(null)}
        />
      )}
      {list && open === "delete" && (
        <ConfirmDialog
          title={`Delete ${list.name}?`}
          confirmLabel={deleting ? "Deleting…" : "Delete"}
          onConfirm={remove}
          onCancel={() => !deleting && setOpen(null)}
        >
          {list.total === 0
            ? "This deletes the list."
            : `This deletes the list and its ${list.total} ${list.total === 1 ? "item" : "items"}.`}{" "}
          You can undo it for a few seconds afterwards.
        </ConfirmDialog>
      )}
    </>
  );
}

// With no signal at all, calling the server fails outright instead of
// answering with a message. Turn that into the same friendly message.
const NO_CONNECTION = "Couldn't save. Check your connection and try again.";
async function callSafely<T>(call: () => Promise<ListActionResult<T>>): Promise<ListActionResult<T>> {
  try {
    return await call();
  } catch {
    return { error: NO_CONNECTION };
  }
}

// ─── Adding items ────────────────────────────────────────────────────────────

// The Add box. Enter (or Add) adds the item, empties the box and keeps the
// cursor there, so on the iPhone the keyboard stays up for the next one.
// Following the "already on the list" rule (planAdd in list-rules.ts): a
// ticked match is unticked instead of copied, and a not-ticked match is just
// pointed out. Either way, the item glows and is scrolled into view.
function AddItemBox({ listId }: { listId: string }) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const [text, setText] = useState("");

  // On a computer, opening a list puts the cursor here, ready to type (like
  // Chat). Not on a phone or tablet: there the keyboard would pop up over the
  // list when you only want to tick things. ("hover + fine pointer" = a mouse
  // or trackpad is the main way of pointing.) Also runs when you come back to
  // a list Next.js kept in the background.
  useEffect(() => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, []);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = text;
    if (!typed.trim()) return;
    // Empty the box straight away so the next item can be typed while this
    // one saves. Keep the cursor in it (inside the tap, so the iPhone keeps
    // the keyboard up).
    setText("");
    inputRef.current?.focus();
    const result = await callSafely(() => addItemAction(listId, typed));
    if (result.error || !result.value) {
      // Put the text back so it isn't lost, unless something new was typed.
      setText((now) => (now === "" ? typed : now));
      toast(result.error ?? "Couldn't add that. Try again.");
      return;
    }
    const { kind, item } = result.value;
    if (kind === "already") toast(`${item.text} is already on the list`);
    if (kind === "unticked") toast(`${item.text} is back on the list`);
    showListItem(item.id);
  }

  return (
    <form onSubmit={add} className="flex gap-2">
      <label htmlFor={fieldId} className="sr-only">
        Add an item
      </label>
      <input
        ref={inputRef}
        id={fieldId}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_ITEM_TEXT}
        placeholder="Add an item"
        autoComplete="off"
        autoCapitalize="sentences"
        enterKeyHint="enter"
        className={`${input} min-w-0 flex-1`}
      />
      <button
        type="submit"
        // Keeps the cursor (and the iPhone keyboard) in the box when tapping Add.
        onMouseDown={(e) => e.preventDefault()}
        className="flex-none rounded-[10px] bg-accent px-4 font-bold text-accent-ink"
      >
        Add
      </button>
    </form>
  );
}

// ─── The items ───────────────────────────────────────────────────────────────

// Press and hold to drag (step 3c): how long a finger must stay on a
// not-ticked row, and how far it may wander meanwhile. One place to tune.
const HOLD_MS = 300;
const HOLD_TOLERANCE = 8; // px

// A change shown on screen straight away, while it saves in the background.
type ItemChange =
  | { kind: "tick"; id: string; tickedAt: string | null }
  | { kind: "remove"; ids: string[] }
  | { kind: "untick-all" }
  | { kind: "move"; id: string; afterId: string | null };

function applyItemChange(items: ItemDTO[], change: ItemChange): ItemDTO[] {
  switch (change.kind) {
    case "move":
      // The same rule the server uses, so the screen matches what's saved.
      return moveAfter(items, change.id, change.afterId) ?? items;
    case "tick":
      return items.map((item) => (item.id === change.id ? { ...item, tickedAt: change.tickedAt } : item));
    case "remove":
      return items.filter((item) => !change.ids.includes(item.id));
    case "untick-all":
      return items.map((item) => (item.tickedAt ? { ...item, tickedAt: null } : item));
  }
}

// "Cleared 1 item" / "Cleared 3 items"
const count = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
// A long item's name, shortened for the message at the bottom.
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 38)}…` : text);

type ToastWithUndo = { message: string; undo: () => void };

// The list's items in THE order (sortItems): not ticked first, then ticked
// under their own heading, which has Untick all and Clear ticked.
//   • Tap anywhere on a row: tick or untick it.
//   • Swipe a row left: Delete (with Undo).
//   • Clear ticked / Untick all: done at once, each with Undo.
//   • Drag a not-ticked row by its ≡ grip (step 3b, computer: mouse or
//     keyboard) into your own order. No Undo: drag it back instead.
//
// Every change shows straight away ("optimistic") and saves in the
// background. If saving fails (no signal in the shop), the screen goes back
// to how it was and a message says why. Nothing is lost silently.
//
// Each row is marked data-list-item for the glow after adding.
export function ItemList({ listId, items }: { listId: string; items: ItemDTO[] }) {
  const toast = useToast();
  // The items as shown: the server's, plus any changes still being saved.
  const [shown, applyChange] = useOptimistic(items, applyItemChange);
  // The item being dragged (its id), for the lifted copy and auto-scroll.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  useDragAutoScroll(draggingId !== null);
  // Mouse: only from the grip (its listeners), after moving 4px, so a plain
  // click on the grip does nothing. Keyboard: Space or Enter on the grip
  // picks the item up, arrows move it, Space or Enter drops it, Escape
  // cancels. Touch (step 3c): press and hold anywhere on the row for
  // HOLD_MS without moving more than HOLD_TOLERANCE; moving sooner is a
  // normal scroll or swipe, and the hold is off for that touch.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: HOLD_MS, tolerance: HOLD_TOLERANCE } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // A steady id, so the page made on the server matches the browser's.
  const dndId = useId();
  // The lifted copy is drawn straight into the page's body, which only
  // exists in the browser (not while the page is made on the server).
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);

  // Shows a change, saves it, then says how it went (with Undo if given).
  function change(optimistic: ItemChange, save: () => Promise<string | null | ToastWithUndo>) {
    startTransition(async () => {
      applyChange(optimistic);
      const outcome = await save();
      if (typeof outcome === "string") toast(outcome);
      else if (outcome) toast(outcome.message, { label: "Undo", onClick: outcome.undo });
    });
  }

  // Undo: puts things back; only says something if that fails.
  function undoWith(call: () => Promise<ListActionResult<void>>) {
    return () =>
      startTransition(async () => {
        const result = await callSafely(call);
        if (result.error) toast(result.error);
      });
  }

  function toggle(item: ItemDTO) {
    const ticked = !item.tickedAt;
    change({ kind: "tick", id: item.id, tickedAt: ticked ? new Date().toISOString() : null }, async () => {
      const result = await callSafely(() => setItemTickedAction(item.id, ticked));
      return result.error;
    });
  }

  // A drag ended: put the item just below the one now above it (or at the
  // top). Dropped where it started, or off the list: nothing changes.
  function drop(event: DragEndEvent, openIds: string[]) {
    setDraggingId(null);
    const id = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    if (!overId || overId === id) return;
    const from = openIds.indexOf(id);
    const to = openIds.indexOf(overId);
    if (from < 0 || to < 0) return;
    const order = openIds.filter((x) => x !== id);
    order.splice(to, 0, id);
    const afterId = to === 0 ? null : order[to - 1];
    change({ kind: "move", id, afterId }, async () => {
      const result = await callSafely(() => moveItemAction(listId, id, afterId));
      return result.error;
    });
  }

  function remove(item: ItemDTO) {
    change({ kind: "remove", ids: [item.id] }, async () => {
      const result = await callSafely(() => deleteItemAction(item.id));
      if (result.error || !result.value) return result.error ?? "Couldn't delete that. Try again.";
      const copy = result.value.item;
      return {
        message: `Deleted ${short(copy.text)}`,
        undo: undoWith(() => restoreItemsAction(listId, [copy])),
      };
    });
  }

  function clearTicked(tickedIds: string[]) {
    change({ kind: "remove", ids: tickedIds }, async () => {
      const result = await callSafely(() => clearTickedAction(listId));
      if (result.error || !result.value) return result.error ?? "Couldn't clear them. Try again.";
      const copies = result.value;
      if (copies.length === 0) return null;
      return {
        message: `Cleared ${count(copies.length)}`,
        undo: undoWith(() => restoreItemsAction(listId, copies)),
      };
    });
  }

  function untickEverything() {
    change({ kind: "untick-all" }, async () => {
      const result = await callSafely(() => untickAllAction(listId));
      if (result.error || !result.value) return result.error ?? "Couldn't untick them. Try again.";
      const ticks = result.value;
      if (ticks.length === 0) return null;
      return {
        message: `Unticked ${count(ticks.length)}`,
        undo: undoWith(() => retickItemsAction(listId, ticks)),
      };
    });
  }

  if (shown.length === 0) return <Status>This list is empty. Add your first item above.</Status>;
  const sorted = sortItems(shown);
  const open = sorted.filter((item) => !item.tickedAt);
  const ticked = sorted.filter((item) => item.tickedAt);
  const row = (item: ItemDTO) => (
    <ItemRow key={item.id} item={item} onToggle={() => toggle(item)} onDelete={() => remove(item)} />
  );
  const openIds = open.map((item) => item.id);
  const lifted = draggingId ? open.find((item) => item.id === draggingId) : undefined;
  const smallButton = "rounded-lg px-2 py-1.5 text-[0.88rem] font-bold";
  return (
    <>
      {open.length > 0 && (
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToWindowEdges]}
          // Our own auto-scroll (use-drag-auto-scroll.ts) knows about the
          // pinned Add box and the tab bar; dnd-kit's own doesn't.
          autoScroll={false}
          accessibility={{ announcements: announcementsFor(open), screenReaderInstructions: { draggable: DRAG_HELP } }}
          onDragStart={(event) => setDraggingId(String(event.active.id))}
          onDragEnd={(event) => drop(event, openIds)}
          onDragCancel={() => setDraggingId(null)}
        >
          <SortableContext items={openIds} strategy={verticalListSortingStrategy}>
            <ul aria-label="To get" className="mt-3 overflow-hidden rounded-xl border border-line bg-surface">
              {open.map((item) => (
                <OpenItemRow key={item.id} item={item} onToggle={() => toggle(item)} onDelete={() => remove(item)} />
              ))}
            </ul>
          </SortableContext>
          {/* The lifted copy that follows the mouse, drawn above everything
              (header, tab bar) so nothing cuts it off. */}
          {inBrowser &&
            createPortal(
              <DragOverlay>{lifted && <LiftedRow text={lifted.text} />}</DragOverlay>,
              document.body,
            )}
        </DndContext>
      )}
      {open.length === 0 && <Status>Everything&apos;s ticked.</Status>}
      {ticked.length > 0 && (
        <section aria-labelledby="ticked-heading" className="mt-5">
          <div className="mb-1 flex items-center justify-between gap-2 px-1">
            <h2
              id="ticked-heading"
              className="font-mono text-[0.78rem] font-medium tracking-[0.06em] text-muted uppercase"
            >
              Ticked ({ticked.length})
            </h2>
            <div className="-mr-2 flex gap-1">
              <button type="button" onClick={untickEverything} className={`${smallButton} text-accent`}>
                Untick all
              </button>
              <button
                type="button"
                onClick={() => clearTicked(ticked.map((item) => item.id))}
                className={`${smallButton} text-high`}
              >
                Clear ticked
              </button>
            </div>
          </div>
          <ul className="overflow-hidden rounded-xl border border-line bg-surface">{ticked.map(row)}</ul>
        </section>
      )}
    </>
  );
}

// One item. The whole row is the tick button (a big target with a basket in
// one hand); swiping it left shows a red Delete button, using the same swipe
// as tasks (use-swipe-reveal.ts). A scroll or a swipe never counts as a tap:
// the browser only reports a tap when the finger didn't move, and the swipe
// swallows the tap that ends it.
//
// ItemRow: a ticked item (can't be dragged). OpenItemRow: a not-ticked item,
// with the ≡ grip for dragging (step 3b).
function ItemRow({ item, onToggle, onDelete }: { item: ItemDTO; onToggle: () => void; onDelete: () => void }) {
  const swipe = useSwipeReveal();
  return <RowView item={item} swipe={swipe} rowRef={swipe.rowRef} onToggle={onToggle} onDelete={onDelete} />;
}

function OpenItemRow({ item, onToggle, onDelete }: { item: ItemDTO; onToggle: () => void; onDelete: () => void }) {
  const swipe = useSwipeReveal();
  // A row with Delete showing (even partly) can't be dragged: close it first.
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging, active } =
    useSortable({
      id: item.id,
      disabled: swipe.offset !== 0 || swipe.dragging,
    });
  const { rowRef, stopWatching } = swipe;
  // Once this row is picked up by a hold, the swipe stops watching the touch.
  useEffect(() => {
    if (isDragging) stopWatching();
  }, [isDragging, stopWatching]);
  // Touch starts on the whole row (press and hold); the mouse and keyboard
  // only from the grip.
  const { onTouchStart, ...gripListeners } = listeners ?? {};
  const holdStart = onTouchStart as React.TouchEventHandler | undefined; // dnd-kit types it as any function
  // Another row is being dragged: this one fades a little.
  const fading = active !== null && !isDragging;
  // The swipe and the drag both need the row itself.
  const setRow = (el: HTMLLIElement | null) => {
    rowRef.current = el;
    setNodeRef(el);
  };
  const grip = { attributes, listeners: gripListeners };
  const slide = { transform, transition, isDragging, fading };
  return (
    <RowView
      item={item}
      swipe={swipe}
      rowRef={setRow}
      onToggle={onToggle}
      onDelete={onDelete}
      holdStart={holdStart}
      gripRef={setActivatorNodeRef}
      grip={grip}
      slide={slide}
    />
  );
}

// The parts of useSortable a row uses: the grip (what you drag by) and how
// the row slides while dragging.
type Sortable = ReturnType<typeof useSortable>;
type RowGrip = Pick<Sortable, "attributes" | "listeners">;
type RowSlide = Pick<Sortable, "transform" | "transition" | "isDragging"> & { fading: boolean };

function RowView({
  item,
  swipe,
  rowRef,
  onToggle,
  onDelete,
  holdStart,
  gripRef,
  grip,
  slide,
}: {
  item: ItemDTO;
  swipe: ReturnType<typeof useSwipeReveal>;
  rowRef: React.Ref<HTMLLIElement>;
  onToggle: () => void;
  onDelete: () => void;
  holdStart?: React.TouchEventHandler;
  gripRef?: React.Ref<HTMLButtonElement>;
  grip?: RowGrip;
  slide?: RowSlide;
}) {
  const { offset, dragging, open, handlers } = swipe;
  const ticked = Boolean(item.tickedAt);
  const reveal = -offset; // how much of the Delete button shows (px)
  // When the last press on this row started (step 3c), to tell a hold from
  // a tap: a finger held for HOLD_MS or longer never ticks the row, whether
  // or not it was dragged. Ticked rows too, so holding feels the same on
  // every row.
  const pressRef = useRef<{ at: number; touch: boolean } | null>(null);
  function onClickCapture(e: React.MouseEvent) {
    const press = pressRef.current;
    pressRef.current = null;
    // e.detail 0: a click from the keyboard (Enter or Space), never a hold.
    if (press?.touch && e.detail > 0 && e.timeStamp - press.at >= HOLD_MS) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    handlers.onClickCapture(e);
  }
  return (
    <li
      ref={rowRef}
      // No text selection, magnifier or Copy menu on rows (holding a row
      // drags it). The Add box and Chat keep theirs. Right-click and
      // Android's long-press menu open nothing here either.
      onContextMenu={(e) => e.preventDefault()}
      className={`relative overflow-hidden border-b border-line select-none [-webkit-touch-callout:none] last:border-b-0 ${
        slide?.isDragging ? "z-[1]" : ""
      }`}
      // While another row is dragged, this one slides up or down to make room.
      style={slide && { transform: CSS.Translate.toString(slide.transform), transition: slide.transition }}
    >
      <div
        {...handlers}
        onClickCapture={onClickCapture}
        onPointerDownCapture={(e) => {
          pressRef.current = { at: e.timeStamp, touch: e.pointerType === "touch" };
        }}
        // Any touch on a row (ticked ones too) switches off the iPhone's own
        // press-and-hold text selection for the whole page until the finger
        // lifts (hold-guard.ts). On a not-ticked row, press and hold also
        // starts a drag (step 3c).
        onTouchStart={(e) => {
          startHoldGuard();
          holdStart?.(e);
        }}
        // The glow after adding goes on this part, under the Delete button.
        data-list-item={item.id}
        // pan-y: up/down still scrolls the page; sideways comes to the swipe.
        // While dragged, the row stays as a faint "it will land here" gap;
        // while another row is dragged, this one fades a little.
        className={`relative flex touch-pan-y bg-surface ${
          slide?.isDragging ? "opacity-35" : slide?.fading ? "opacity-70" : ""
        }`}
        style={{
          // The text never moves left, so an item's start always shows; with
          // the Delete button fully out, it makes room and wraps instead.
          ...(open && { paddingRight: DELETE_WIDTH }),
          transition: "padding-right 0.2s ease-out, opacity 0.15s",
        }}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={ticked}
          onClick={onToggle}
          className="flex min-h-13 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-3! focus-visible:rounded-[10px] focus-visible:outline-accent"
        >
          <TickCircle ticked={ticked} />
          <span className={`min-w-0 flex-1 break-words ${ticked ? "text-muted line-through" : ""}`}>{item.text}</span>
        </button>
        {grip && (
          <button
            type="button"
            ref={gripRef}
            {...grip.attributes}
            {...grip.listeners}
            aria-label={`Move ${item.text}`}
            // Keeps the swipe out of it: a sideways wobble while dragging
            // mustn't start a swipe. (The drag listens to the mouse itself.)
            onPointerDown={(e) => e.stopPropagation()}
            // Only with a mouse or trackpad (hover + fine pointer). Phones get
            // press and hold instead (step 3c). Hidden, keeping its space,
            // while Delete is showing, so the text doesn't jump.
            className={`hidden w-11 flex-none cursor-grab items-center justify-center text-muted hover:bg-bg hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-3! focus-visible:rounded-[10px] focus-visible:outline-accent active:cursor-grabbing [@media(hover:hover)_and_(pointer:fine)]:flex ${
              offset !== 0 ? "invisible" : ""
            }`}
          >
            <GripIcon />
          </button>
        )}
      </div>
      {/* On top of the row's right side; slides in from the right edge. */}
      <button
        type="button"
        onClick={onDelete}
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
        aria-label={`Delete ${item.text}`}
        className="absolute inset-y-0 right-0 z-[1] flex items-center justify-center overflow-hidden bg-high font-bold whitespace-nowrap text-white"
        style={{ width: reveal, transition: dragging ? "none" : "width 0.2s ease-out" }}
      >
        Delete
      </button>
    </li>
  );
}

function TickCircle({ ticked }: { ticked: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-[1.375rem] flex-none items-center justify-center rounded-full border-2 ${
        ticked ? "border-accent bg-accent text-accent-ink" : "border-muted"
      }`}
    >
      {ticked && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" className="size-3">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </span>
  );
}

// ≡ : three short lines.
function GripIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="size-5">
      <path d="M5 8h14M5 12h14M5 16h14" />
    </svg>
  );
}

// The copy of a row that follows the mouse while dragging: lifted, with a
// shadow and a slightly lighter background, a touch bigger (a quick "pop"
// as it's picked up). It looks nothing like a tick.
function LiftedRow({ text }: { text: string }) {
  return (
    // Never selectable, no Copy menu: it's under the finger while dragging.
    <div className="lift-in flex min-h-13 cursor-grabbing items-center select-none [-webkit-touch-callout:none] gap-3 rounded-xl border border-line bg-bg px-4 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,.35)]">
      <TickCircle ticked={false} />
      <span className="min-w-0 flex-1 break-words">{text}</span>
      <span className="flex w-11 flex-none justify-center text-ink">
        <GripIcon />
      </span>
    </div>
  );
}

// What a screen reader says while dragging with the keyboard.
const DRAG_HELP =
  "To move an item, press Space or Enter on its grip. Use the up and down arrow keys to move it, then Space or Enter to drop it, or Escape to cancel.";

function announcementsFor(open: ItemDTO[]): Announcements {
  const name = (id: string | number) => open.find((item) => item.id === id)?.text ?? "the item";
  const place = (id: string | number) => `${open.findIndex((item) => item.id === id) + 1} of ${open.length}`;
  return {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${name(active.id)} is now at place ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) =>
      over ? `${name(active.id)} dropped at place ${place(over.id)}.` : `${name(active.id)} dropped where it was.`,
    onDragCancel: ({ active }) => `Cancelled. ${name(active.id)} is back where it was.`,
  };
}

// For useSyncExternalStore: nothing to listen to.
const noSubscribe = () => () => {};

// ─── Small pop-ups ───────────────────────────────────────────────────────────

const dialogClass =
  "m-auto w-[min(22.5rem,calc(100%-2rem))] rounded-[18px] bg-bg p-0 text-ink backdrop:bg-[rgba(10,16,12,.45)]";

// The ⋯ menu: Rename, Delete list, Cancel.
function MenuDialog({
  title,
  onRename,
  onDelete,
  onClose,
}: {
  title: string;
  onRename: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdropClose = useBackdropClose(onClose);
  const titleId = useId();
  useModalDialog(ref);

  const option = "w-full rounded-xl border border-line bg-surface p-3 text-left font-bold";
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={(e) => !reopened(e) && onClose()} {...backdropClose} className={dialogClass}>
      <div className="sheet-in flex flex-col gap-2.5 p-5">
        <h2 id={titleId} className="mb-1 font-display text-[1.15rem] font-bold break-words">
          {title}
        </h2>
        <button type="button" onClick={onRename} className={`${option} text-ink`}>
          Rename
        </button>
        <button type="button" onClick={onDelete} className={`${option} text-high`}>
          Delete list
        </button>
        <button type="button" onClick={onClose} className="mt-1 p-2 font-bold text-muted">
          Cancel
        </button>
      </div>
    </dialog>
  );
}

// The box for a list's name (New list, Rename). If the name is the same as
// another list's (ignoring capitals, spaces and simple plurals), says so and
// offers to open that list instead.
function NameDialog({
  title,
  submitLabel,
  initial,
  picked,
  save,
  onSaved,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial: string;
  picked: string[];
  save: (name: string) => Promise<ListActionResult<{ id: string; name: string }>>;
  onSaved: (list: { id: string; name: string }) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdropClose = useBackdropClose(onClose);
  const titleId = useId();
  const fieldId = useId();
  const [name, setName] = useState(initial);
  const [problem, setProblem] = useState<{ error: string; existing?: { id: string; name: string } } | null>(null);
  const [saving, setSaving] = useState(false);
  useModalDialog(ref);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    if (name.trim() === initial.trim() && initial) return onClose(); // nothing changed
    setSaving(true);
    setProblem(null);
    const result = await save(name);
    setSaving(false);
    if (result.error || !result.value) {
      setProblem({ error: result.error ?? "Something went wrong.", existing: result.existing });
      return;
    }
    onClose();
    onSaved(result.value);
  }

  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={(e) => !reopened(e) && onClose()} {...backdropClose} className={dialogClass}>
      <form onSubmit={submit} className="sheet-in flex flex-col gap-3.5 p-5">
        <h2 id={titleId} className="font-display text-[1.15rem] font-bold">
          {title}
        </h2>
        <div className={fieldLabel}>
          <label htmlFor={fieldId}>Name</label>
          <input
            id={fieldId}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_LIST_NAME}
            placeholder="Groceries"
            autoComplete="off"
            enterKeyHint="done"
            required
            autoFocus
            className={input}
          />
        </div>
        {problem && (
          <div role="alert" className="text-[0.92rem]">
            <p className="text-high">{problem.error}</p>
            {problem.existing && (
              <Link href={listsHref(picked, problem.existing.id)} onClick={onClose} className={`mt-1 inline-block ${linkClass}`}>
                Open {problem.existing.name} →
              </Link>
            )}
          </div>
        )}
        <div className="mt-1 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-line bg-surface p-3 font-bold text-ink">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-accent p-3 font-bold text-accent-ink disabled:opacity-60"
          >
            {saving ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
