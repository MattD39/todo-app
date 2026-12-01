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
//   - the "5 left" label and the summary line under the Lists title.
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

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
if (failures) process.exit(1);
