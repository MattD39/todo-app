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
