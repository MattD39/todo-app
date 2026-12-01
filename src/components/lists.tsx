"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import {
  createListAction,
  deleteListAction,
  renameListAction,
  restoreListAction,
  type ListActionResult,
} from "@/app/list-actions";
import type { ListSummary } from "@/lib/lists";
import { leftLabel, MAX_LIST_NAME } from "@/lib/list-rules";
import { ConfirmDialog } from "./confirm-dialog";
import { fieldLabel, input } from "./form-styles";
import { Status } from "./status";
import { useToast } from "./toast";
import { useBackdropClose } from "./use-backdrop-close";
import { reopened, useModalDialog } from "./use-modal-dialog";

// The Lists screens' interactive parts (Feature 2, step 2b):
//   • ListsOverview — the Lists screen: New list + a row per list
//   • ListPage      — a list's own page: ← Lists, ⋯ (Rename, Delete list)
//   • NameDialog    — the small box for a new list's name, or a new name
// Items (add, tick, Clear ticked, Untick all) come in step 2c.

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

export function ListPage({ list, picked }: { list: ListSummary | null; picked: string[] }) {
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
      <div className="mt-1 flex items-center justify-between gap-3">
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

      {list && list.total === 0 && <Status>This list is empty.</Status>}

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
