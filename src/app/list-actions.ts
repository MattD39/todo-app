"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  addItem,
  clearTicked,
  createList,
  deleteItem,
  deleteList,
  ListError,
  moveItem,
  renameList,
  restoreItems,
  restoreList,
  retickItems,
  setItemTicked,
  untickAll,
  type AddResult,
  type DeletedList,
  type ItemDTO,
} from "@/lib/lists";

// Server actions for Lists: functions the browser can call. Anyone could call
// these directly, so they never trust the input — they hand it to
// src/lib/lists.ts, which checks who's signed in, checks every field, and
// only touches that person's lists.

// error: a message to show. existing: the list a name clashed with, so the
// screen can offer "Open Groceries".
export type ListActionResult<T> = {
  error: string | null;
  existing?: { id: string; name: string };
  value?: T;
};

export async function createListAction(name: unknown): Promise<ListActionResult<{ id: string; name: string }>> {
  if (typeof name !== "string") return { error: "Give the list a name." };
  return run("make the list", () => createList(name));
}

export async function renameListAction(
  id: unknown,
  name: unknown,
): Promise<ListActionResult<{ id: string; name: string }>> {
  if (typeof id !== "string" || typeof name !== "string") return { error: "Something went wrong." };
  return run("rename the list", () => renameList(id, name));
}

export async function deleteListAction(id: unknown): Promise<ListActionResult<DeletedList>> {
  if (typeof id !== "string") return { error: "Something went wrong." };
  // No refresh: the screen leaves the deleted list's page itself (to Lists),
  // instead of redrawing it as "doesn't exist" first.
  return run("delete the list", () => deleteList(id), { refresh: false });
}

export async function restoreListAction(copy: unknown): Promise<ListActionResult<{ id: string; name: string }>> {
  return run("bring the list back", () => restoreList(copy));
}

// ─── Items ───────────────────────────────────────────────────────────────────

export async function addItemAction(listId: unknown, text: unknown): Promise<ListActionResult<AddResult>> {
  if (typeof listId !== "string" || typeof text !== "string") return { error: "Something went wrong." };
  return run("add that", () => addItem(listId, text));
}

export async function setItemTickedAction(itemId: unknown, ticked: unknown): Promise<ListActionResult<void>> {
  if (typeof itemId !== "string" || typeof ticked !== "boolean") return { error: "Something went wrong." };
  return run(ticked ? "tick that" : "untick that", () => setItemTicked(itemId, ticked));
}

// Saves a drag: puts the item just below afterId (null = at the top).
export async function moveItemAction(listId: unknown, itemId: unknown, afterId: unknown): Promise<ListActionResult<void>> {
  if (typeof listId !== "string" || typeof itemId !== "string" || (afterId !== null && typeof afterId !== "string")) {
    return { error: "Something went wrong." };
  }
  return run("move that", () => moveItem(listId, itemId, afterId));
}

export async function deleteItemAction(
  itemId: unknown,
): Promise<ListActionResult<{ listId: string; item: ItemDTO }>> {
  if (typeof itemId !== "string") return { error: "Something went wrong." };
  return run("delete that", () => deleteItem(itemId));
}

export async function clearTickedAction(listId: unknown): Promise<ListActionResult<ItemDTO[]>> {
  if (typeof listId !== "string") return { error: "Something went wrong." };
  return run("clear the ticked items", () => clearTicked(listId));
}

export async function untickAllAction(listId: unknown): Promise<ListActionResult<{ id: string; tickedAt: string }[]>> {
  if (typeof listId !== "string") return { error: "Something went wrong." };
  return run("untick them", () => untickAll(listId));
}

// Undo for deleting an item and for Clear ticked.
export async function restoreItemsAction(listId: unknown, copies: unknown): Promise<ListActionResult<void>> {
  if (typeof listId !== "string") return { error: "Something went wrong." };
  return run("bring that back", () => restoreItems(listId, copies));
}

// Undo for Untick all.
export async function retickItemsAction(listId: unknown, ticks: unknown): Promise<ListActionResult<void>> {
  if (typeof listId !== "string") return { error: "Something went wrong." };
  return run("undo that", () => retickItems(listId, ticks));
}

// Shared by every action: do the change, turn problems into a friendly
// message, and refresh the page so it shows the latest data.
async function run<T>(
  verb: string,
  change: () => Promise<T>,
  options = { refresh: true },
): Promise<ListActionResult<T>> {
  let value: T;
  try {
    value = await change();
  } catch (error) {
    // If the login has expired, getCurrentUser() "throws" a redirect to /login.
    // That isn't a real error, so let Next.js carry it out.
    unstable_rethrow(error);
    if (error instanceof ListError) return { error: error.message, existing: error.existing };
    console.error(`List: couldn't ${verb}`, error);
    return { error: `Couldn't ${verb}. Check your connection and try again.` };
  }
  if (options.refresh) refresh();
  return { error: null, value };
}
