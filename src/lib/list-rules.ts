// Plain rules for Lists (Feature 2): names, near-copies, sorting, counts.
// No database, no login, so `npm run check:lists` can test them for free.
// Used by the app now and by Chat and the connector later, so everyone
// follows the same rules.

// Same sizes the database enforces (prisma/migrations/20261201120000_lists).
export const MAX_LIST_NAME = 40;
export const MAX_ITEM_TEXT = 200;
// Sensible limits per person / per list, checked by the app.
export const MAX_LISTS = 50;
export const MAX_ITEMS_PER_LIST = 500;

// "  Food   shop " → "Food shop"
export function cleanListName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

// Checks a (cleaned) name. Returns a message to show, or null if it's fine.
export function checkListName(name: string): string | null {
  if (!name) return "Give the list a name.";
  if (name.length > MAX_LIST_NAME) return `A list name can be up to ${MAX_LIST_NAME} characters.`;
  return null;
}

// Two names count as the same list when their keys match: capitals and extra
// spaces don't matter, and neither do simple plurals on the last word
// ("Groceries" = "grocery", "Boxes" = "box", "Dishes" = "dish",
// "Gifts" = "gift"). Plurals this can't spot ("clothes" vs "cloth") are
// allowed as separate lists, which is harmless.
export function listNameKey(name: string): string {
  const words = cleanListName(name).toLowerCase().split(" ");
  const last = words.pop() ?? "";
  words.push(singular(last));
  return words.join(" ");
}

function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y"; // groceries → grocery
  if (word.length > 3 && /(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2); // boxes → box
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1); // gifts → gift (not "dress")
  return word;
}

// The existing list a new or renamed name clashes with, if any. `exceptId`:
// the list being renamed, so "Groceries" → "groceries" (just changing the
// capitals) is allowed.
export function findSimilarList<T extends { id: string; name: string }>(
  name: string,
  lists: T[],
  exceptId?: string,
): T | null {
  const key = listNameKey(name);
  return lists.find((list) => list.id !== exceptId && listNameKey(list.name) === key) ?? null;
}

// A to Z, ignoring capitals, reading numbers as numbers ("Trip 2" before "Trip 10").
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
export function sortLists<T extends { name: string }>(lists: T[]): T[] {
  return [...lists].sort((a, b) => collator.compare(a.name, b.name));
}

// "5 left" next to a list's name: how many items aren't ticked yet.
export function leftLabel(left: number): string {
  return `${left} left`;
}

// The summary line under the Lists title: "3 lists · 14 items left".
export function listsSummary(lists: { left: number }[]): string {
  if (lists.length === 0) return "No lists yet";
  const left = lists.reduce((sum, list) => sum + list.left, 0);
  const listWord = lists.length === 1 ? "list" : "lists";
  const itemWord = left === 1 ? "item" : "items";
  return `${lists.length} ${listWord} · ${left} ${itemWord} left`;
}

// ─── Items (step 2c) ─────────────────────────────────────────────────────────

export type ItemLike = { id: string; text: string; addedAt: string; tickedAt: string | null };

// "  2 x   milk " → "2 x milk"
export function cleanItemText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Checks a (cleaned) item. Returns a message to show, or null if it's fine.
export function checkItemText(text: string): string | null {
  if (!text) return "Type something to add.";
  if (text.length > MAX_ITEM_TEXT) return `An item can be up to ${MAX_ITEM_TEXT} characters.`;
  return null;
}

// Items match the same way list names do: capitals, extra spaces and simple
// plurals on the last word don't matter ("egg" = "Eggs"), but different
// wording does ("2 x milk" isn't "milk").
export const itemKey = listNameKey;

// What adding `text` to a list should do:
//   - "add":     it isn't on the list yet → add it;
//   - "untick":  it's there, ticked (bought last time) → untick it, no copy;
//   - "already": it's there and not ticked yet → nothing to do.
export function planAdd<T extends ItemLike>(
  text: string,
  items: T[],
): { kind: "add" } | { kind: "untick" | "already"; item: T } {
  const key = itemKey(text);
  const matches = items.filter((item) => itemKey(item.text) === key);
  // If somehow there are several, a not-ticked one wins (nothing to change).
  const open = matches.find((item) => !item.tickedAt);
  if (open) return { kind: "already", item: open };
  if (matches[0]) return { kind: "untick", item: matches[0] };
  return { kind: "add" };
}

// An item's place in its list (step 3a): smaller = higher up. A new item's
// place is the moment it was added, in microseconds since 1970, the same
// number the database gives one when none is set. So "now" is always below
// everything already there, including a list renumbered by dragging (3b),
// whose places are small numbers.
export function positionAt(when: Date | string): number {
  return (typeof when === "string" ? Date.parse(when) : when.getTime()) * 1000;
}

export type PlacedItem = ItemLike & { position: number };

// THE order of a list's items, decided only here:
//   1. not ticked, in their place (`position`): the order they were added,
//      new ones at the end, until you drag them (3b). Ticking doesn't
//      change an item's place, so unticking puts it back where it was;
//   2. then ticked, most recently ticked first (a mis-tap is easy to spot).
// Same place: oldest added first, then by id, so the order never jumps
// around between loads.
export function sortItems<T extends PlacedItem>(items: T[]): T[] {
  const byId = (a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const open = items
    .filter((i) => !i.tickedAt)
    .sort((a, b) => a.position - b.position || a.addedAt.localeCompare(b.addedAt) || byId(a, b));
  const ticked = items
    .filter((i) => i.tickedAt)
    .sort((a, b) => b.tickedAt!.localeCompare(a.tickedAt!) || byId(a, b));
  return [...open, ...ticked];
}

// ─── Dragging an item to a new place (step 3b) ───────────────────────────────

// Moves a not-ticked item to just below `afterId` (another not-ticked item),
// or to the top when afterId is null. Used by the server to save a drag and
// by the screen to show it straight away, so both agree.
//
// Every item, ticked ones too, is in one line by place. The moved item is
// taken out and put back just after afterId, then the whole line is
// renumbered 1, 2, 3… Ticked items keep their place in that line, so
// unticking one still puts it back in its spot. New items (placed by time,
// a huge number) still land at the bottom.
//
// Returns every item with its new place, or null when the move doesn't make
// sense: the item isn't there or is ticked, or afterId isn't a different
// not-ticked item on the list (something changed meanwhile).
export function moveAfter<T extends PlacedItem>(items: T[], id: string, afterId: string | null): T[] | null {
  const moving = items.find((i) => i.id === id);
  if (!moving || moving.tickedAt) return null;
  if (afterId !== null) {
    const after = items.find((i) => i.id === afterId);
    if (!after || after.tickedAt || afterId === id) return null;
  }
  const line = [...items]
    .sort((a, b) => a.position - b.position || a.addedAt.localeCompare(b.addedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .filter((i) => i.id !== id);
  const at = afterId === null ? 0 : line.findIndex((i) => i.id === afterId) + 1;
  line.splice(at, 0, moving);
  return line.map((item, index) => ({ ...item, position: index + 1 }));
}

// ─── Ticking from Chat: does an item also match an open task? (step 2d-3) ───

// The words in some text, each with capitals and simple plurals ignored
// ("Eggs" → "egg"). Short words and numbers are left out ("2 x milk" → milk).
export function wordKeys(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{M}][\p{L}\p{M}’'-]*/gu) ?? [];
  return new Set(words.filter((w) => w.length >= 3).map((w) => listNameKey(w)));
}

// True when every main word of a list item is in a task's title, so "tick off
// milk" could mean the item "Milk" or the task "Buy milk". Chat then asks.
export function itemMatchesTask(itemText: string, taskTitle: string): boolean {
  const item = wordKeys(itemText);
  if (item.size === 0) return false;
  const title = wordKeys(taskTitle);
  return [...item].every((w) => title.has(w));
}
