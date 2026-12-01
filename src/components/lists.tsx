"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useId, useOptimistic, useRef, useState } from "react";
import {
  addItemAction,
  clearTickedAction,
  createListAction,
  deleteItemAction,
  deleteListAction,
  renameListAction,
  restoreItemsAction,
  restoreListAction,
  retickItemsAction,
  setItemTickedAction,
  untickAllAction,
  type ListActionResult,
} from "@/app/list-actions";
import type { ItemDTO, ListDetail, ListSummary } from "@/lib/lists";
import { leftLabel, MAX_ITEM_TEXT, MAX_LIST_NAME, sortItems } from "@/lib/list-rules";
import { showListItem } from "./added-glow";
import { ConfirmDialog } from "./confirm-dialog";
import { fieldLabel, input } from "./form-styles";
import { Status } from "./status";
import { useToast } from "./toast";
import { useBackdropClose } from "./use-backdrop-close";
import { reopened, useModalDialog } from "./use-modal-dialog";
import { DELETE_WIDTH, useSwipeReveal } from "./use-swipe-reveal";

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
                className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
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

// A change shown on screen straight away, while it saves in the background.
type ItemChange =
  | { kind: "tick"; id: string; tickedAt: string | null }
  | { kind: "remove"; ids: string[] }
  | { kind: "untick-all" };

function applyItemChange(items: ItemDTO[], change: ItemChange): ItemDTO[] {
  switch (change.kind) {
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
  const smallButton = "rounded-lg px-2 py-1.5 text-[0.88rem] font-bold";
  return (
    <>
      {open.length > 0 && (
        <ul aria-label="To get" className="mt-3 overflow-hidden rounded-xl border border-line bg-surface">
          {open.map(row)}
        </ul>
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
function ItemRow({ item, onToggle, onDelete }: { item: ItemDTO; onToggle: () => void; onDelete: () => void }) {
  const { offset, dragging, open, rowRef, handlers } = useSwipeReveal();
  const ticked = Boolean(item.tickedAt);
  const reveal = -offset; // how much of the Delete button shows (px)
  return (
    <li ref={rowRef} className="relative overflow-hidden border-b border-line last:border-b-0">
      <div
        {...handlers}
        // The glow after adding goes on this part, under the Delete button.
        data-list-item={item.id}
        // pan-y: up/down still scrolls the page; sideways comes to the swipe.
        className={`relative touch-pan-y bg-surface ${dragging ? "select-none" : ""}`}
        style={{
          // The text never moves left, so an item's start always shows; with
          // the Delete button fully out, it makes room and wraps instead.
          ...(open && { paddingRight: DELETE_WIDTH }),
          transition: "padding-right 0.2s ease-out",
        }}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={ticked}
          onClick={onToggle}
          className="flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden
            className={`flex size-[22px] flex-none items-center justify-center rounded-full border-2 ${
              ticked ? "border-accent bg-accent text-accent-ink" : "border-muted"
            }`}
          >
            {ticked && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" className="size-3">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            )}
          </span>
          <span className={`min-w-0 flex-1 break-words ${ticked ? "text-muted line-through" : ""}`}>{item.text}</span>
        </button>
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

// ─── Small pop-ups ───────────────────────────────────────────────────────────

const dialogClass =
  "m-auto w-[min(360px,calc(100%-32px))] rounded-[18px] bg-bg p-0 text-ink backdrop:bg-[rgba(10,16,12,.45)]";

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
