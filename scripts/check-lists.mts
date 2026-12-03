// Checks the plain rules for Lists (src/lib/list-rules.ts).
//
// Run with: npm run check:lists
//
// Free and quick: no Claude, no database. Checks:
//   - near-copy names count as the same list (capitals, spaces, simple
//     plurals), and different names don't;
//   - renaming a list to its own name with new capitals is allowed;
//   - name tidying and the name checks (empty, too long);
//   - A-to-Z order (capitals ignored, numbers read as numbers);
//   - the "5 left" label and the summary line under the Lists title;
//   - items: tidying, the "already on the list" rule (incl. "egg" = "Eggs"),
//     and THE order (not ticked in their place, then ticked newest first);
//   - places (3a): the place beats the added time, new items go to the
//     bottom, unticking puts an item back in its place.
// Exits with an error if any check fails.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": path.join(root, "src") + path.sep } });
const rules = await jiti.import<typeof import("../src/lib/list-rules.ts")>(path.join(root, "src/lib/list-rules.ts"));

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `\n      ${detail}` : ""}`);
}
const same = (a: string, b: string) => rules.listNameKey(a) === rules.listNameKey(b);

console.log("\nNear-copy names count as the same list");
for (const [a, b] of [
  ["Groceries", "grocery"],
  ["Groceries", "GROCERIES"],
  ["Groceries", "  groceries  "],
  ["Food shop", "food   shops"],
  ["Boxes", "box"],
  ["Dishes", "dish"],
  ["Gifts", "gift"],
  ["Packing", "packing"],
  ["Christmas gifts", "christmas gift"],
]) {
  check(`"${a}" = "${b}"`, same(a, b), `${rules.listNameKey(a)} vs ${rules.listNameKey(b)}`);
}

console.log("\nDifferent names stay different");
for (const [a, b] of [
  ["Packing", "Parking"],
  ["Groceries", "Grocery store"],
  ["Dress", "Dre"], // "dress" isn't a plural
  ["Gas", "Ga"], // short words are left alone
  ["Work", "Home"],
  ["Trip 1", "Trip 2"],
]) {
  check(`"${a}" ≠ "${b}"`, !same(a, b), `both became ${rules.listNameKey(a)}`);
}

console.log("\nFinding the list a name clashes with");
const lists = [
  { id: "1", name: "Groceries" },
  { id: "2", name: "Packing" },
];
check("new 'grocery' clashes with Groceries", rules.findSimilarList("grocery", lists)?.name === "Groceries");
check("new 'Camping' clashes with nothing", rules.findSimilarList("Camping", lists) === null);
check("renaming Groceries to 'groceries' is allowed", rules.findSimilarList("groceries", lists, "1") === null);
check("renaming Packing to 'Grocery' still clashes", rules.findSimilarList("Grocery", lists, "2")?.name === "Groceries");

console.log("\nTidying and checking names");
check("spaces tidied", rules.cleanListName("  Food    shop ") === "Food shop");
check("empty name refused", rules.checkListName("") !== null);
check(`${rules.MAX_LIST_NAME} characters is fine`, rules.checkListName("x".repeat(rules.MAX_LIST_NAME)) === null);
check(`${rules.MAX_LIST_NAME + 1} characters is refused`, rules.checkListName("x".repeat(rules.MAX_LIST_NAME + 1)) !== null);
check("a normal name is fine", rules.checkListName("Groceries") === null);

console.log("\nA to Z");
const sorted = rules.sortLists([{ name: "packing" }, { name: "Trip 10" }, { name: "Groceries" }, { name: "Trip 2" }, { name: "apples" }]);
check(
  "capitals ignored, numbers read as numbers",
  JSON.stringify(sorted.map((l) => l.name)) === JSON.stringify(["apples", "Groceries", "packing", "Trip 2", "Trip 10"]),
  JSON.stringify(sorted.map((l) => l.name)),
);

console.log("\nCounts");
check('"5 left"', rules.leftLabel(5) === "5 left");
check('"0 left"', rules.leftLabel(0) === "0 left");
check("no lists", rules.listsSummary([]) === "No lists yet");
check("one list, one item", rules.listsSummary([{ left: 1 }]) === "1 list · 1 item left");
check("three lists", rules.listsSummary([{ left: 5 }, { left: 0 }, { left: 9 }]) === "3 lists · 14 items left");

console.log("\nItems: tidying and checking");
check("item spaces tidied", rules.cleanItemText("  2 x   milk ") === "2 x milk");
check("empty item refused", rules.checkItemText("") !== null);
check(`${rules.MAX_ITEM_TEXT} characters is fine`, rules.checkItemText("x".repeat(rules.MAX_ITEM_TEXT)) === null);
check(`${rules.MAX_ITEM_TEXT + 1} characters is refused`, rules.checkItemText("x".repeat(rules.MAX_ITEM_TEXT + 1)) !== null);

console.log("\nItems: the \"already on the list\" rule");
// An item; its place defaults to when it was added (as for every new item).
const T = (id: string, text: string, addedAt: string, tickedAt: string | null = null, position?: number) => ({
  id,
  text,
  addedAt,
  tickedAt,
  position: position ?? rules.positionAt(addedAt),
});
const shopping = [
  T("a", "Milk", "2026-12-01T10:00:00.000Z"),
  T("b", "Eggs", "2026-12-01T10:01:00.000Z", "2026-12-01T12:00:00.000Z"),
  T("c", "2 x bread", "2026-12-01T10:02:00.000Z"),
];
const plan = (text: string) => rules.planAdd(text, shopping);
check("new item → add", plan("Butter").kind === "add");
check("'milk' while Milk is not ticked → already", plan("milk").kind === "already");
check("'MILK  ' → already (capitals, spaces)", plan("MILK  ").kind === "already");
const egg = plan("egg");
check("'egg' while Eggs is ticked → untick Eggs", egg.kind === "untick" && "item" in egg && egg.item.id === "b");
check("'bread' isn't '2 x bread' → add", plan("bread").kind === "add");
const both = rules.planAdd("milk", [T("x", "milk", "2026-12-01T09:00:00.000Z", "2026-12-01T11:00:00.000Z"), T("y", "Milk", "2026-12-01T10:00:00.000Z")]);
check("ticked and not-ticked copies → the not-ticked one is 'already'", both.kind === "already" && "item" in both && both.item.id === "y");

console.log("\nItems: the order");
const order = rules
  .sortItems([
    T("t1", "ticked first", "2026-12-01T09:00:00.000Z", "2026-12-01T11:00:00.000Z"),
    T("o2", "added second", "2026-12-01T10:00:00.000Z"),
    T("t2", "ticked last", "2026-12-01T09:30:00.000Z", "2026-12-01T12:00:00.000Z"),
    T("o1", "added first", "2026-12-01T08:00:00.000Z"),
    T("o3", "added third", "2026-12-01T10:30:00.000Z"),
  ])
  .map((i) => i.id);
check(
  "not ticked oldest first, then ticked newest-ticked first",
  JSON.stringify(order) === JSON.stringify(["o1", "o2", "o3", "t2", "t1"]),
  JSON.stringify(order),
);
const tie = rules.sortItems([T("b", "x", "2026-12-01T08:00:00.000Z"), T("a", "y", "2026-12-01T08:00:00.000Z")]).map((i) => i.id);
check("added at the same moment → steady order (by id)", JSON.stringify(tie) === JSON.stringify(["a", "b"]));

console.log("\nItems: their place in the list (step 3a)");
const ids = (items: ReturnType<typeof T>[]) => rules.sortItems(items).map((i) => i.id);
const sameOrder = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
// A list dragged into its own order (places 1, 2, 3), oldest added at the bottom.
const dragged = [
  T("old", "added first", "2026-12-01T08:00:00.000Z", null, 3),
  T("mid", "added second", "2026-12-01T09:00:00.000Z", null, 1),
  T("new", "added third", "2026-12-01T10:00:00.000Z", null, 2),
];
check("the place decides the order, not when it was added", sameOrder(ids(dragged), ["mid", "new", "old"]), JSON.stringify(ids(dragged)));
const fresh = T("fresh", "just added", "2026-12-03T12:00:00.000Z");
check("a new item goes below a dragged list", sameOrder(ids([...dragged, fresh]), ["mid", "new", "old", "fresh"]));
const tickedMid = dragged.map((i) => (i.id === "mid" ? { ...i, tickedAt: "2026-12-03T13:00:00.000Z" } : i));
check("a ticked item leaves its place…", sameOrder(ids(tickedMid), ["new", "old", "mid"]));
check("…and unticking puts it back there", sameOrder(ids(tickedMid.map((i) => ({ ...i, tickedAt: null }))), ["mid", "new", "old"]));
const samePlace = [T("b", "x", "2026-12-01T09:00:00.000Z", null, 5), T("a", "y", "2026-12-01T09:00:00.000Z", null, 5), T("c", "z", "2026-12-01T08:00:00.000Z", null, 5)];
check("same place → oldest added first, then by id", sameOrder(ids(samePlace), ["c", "a", "b"]), JSON.stringify(ids(samePlace)));
const at = "2026-12-03T12:34:56.789Z";
check("positionAt: a date and its text give the same place", rules.positionAt(at) === rules.positionAt(new Date(at)));
check("positionAt: a whole number (stored exactly)", Number.isSafeInteger(rules.positionAt(at)));
check("positionAt: later → lower down", rules.positionAt("2026-12-03T12:00:00.001Z") > rules.positionAt("2026-12-03T12:00:00.000Z"));

console.log("\nItems: dragging to a new place (step 3b)");
// Milk, Eggs (ticked), Bread, Jam, in that line by place.
const line = [
  T("milk", "Milk", "2026-12-01T08:00:00.000Z"),
  T("eggs", "Eggs", "2026-12-01T09:00:00.000Z", "2026-12-02T10:00:00.000Z"),
  T("bread", "Bread", "2026-12-01T10:00:00.000Z"),
  T("jam", "Jam", "2026-12-01T11:00:00.000Z"),
];
const moved = (id: string, afterId: string | null) => {
  const result = rules.moveAfter(line, id, afterId);
  return result ? ids(result) : null;
};
check("move to the top (afterId null)", sameOrder(moved("jam", null) ?? [], ["jam", "milk", "bread", "eggs"]), JSON.stringify(moved("jam", null)));
check("move down, just below another item", sameOrder(moved("milk", "bread") ?? [], ["bread", "milk", "jam", "eggs"]), JSON.stringify(moved("milk", "bread")));
check("move up, just below another item", sameOrder(moved("jam", "milk") ?? [], ["milk", "jam", "bread", "eggs"]), JSON.stringify(moved("jam", "milk")));
const renumbered = rules.moveAfter(line, "jam", null) ?? [];
check(
  "places renumbered 1, 2, 3, 4 (ticked item included)",
  sameOrder(
    [...renumbered].sort((a, b) => a.position - b.position).map((i) => `${i.id}:${i.position}`),
    ["jam:1", "milk:2", "eggs:3", "bread:4"],
  ),
  JSON.stringify(renumbered.map((i) => `${i.id}:${i.position}`)),
);
const afterMove = rules.moveAfter(line, "milk", "bread") ?? [];
check(
  "a ticked item keeps its spot: unticked after a drag, it's back where it was",
  sameOrder(ids(afterMove.map((i) => ({ ...i, tickedAt: null }))), ["eggs", "bread", "milk", "jam"]),
  JSON.stringify(ids(afterMove.map((i) => ({ ...i, tickedAt: null })))),
);
check("a new item still lands below a dragged list", sameOrder(ids([...afterMove, T("tea", "Tea", "2026-12-03T12:00:00.000Z")]).slice(0, 4), ["bread", "milk", "jam", "tea"]));
check("a ticked item can't be moved", rules.moveAfter(line, "eggs", null) === null);
check("can't go below a ticked item", rules.moveAfter(line, "milk", "eggs") === null);
check("an item that isn't there (deleted meanwhile) → refused", rules.moveAfter(line, "gone", null) === null);
check("below an item that isn't there → refused", rules.moveAfter(line, "milk", "gone") === null);
check("below itself → refused", rules.moveAfter(line, "milk", "milk") === null);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
if (failures) process.exit(1);
