// Checks the invite-list rules for "Create account" (src/lib/invites.ts).
//
// Run with: npm run check:invites
//
// Free and quick: no Supabase, no database, no real emails (made-up
// example.com addresses only, since the repo is public). Checks:
//   - the list is read correctly (commas, spaces, capitals, blank entries);
//   - an empty or missing list lets nobody in;
//   - only exact matches count (no "almost the same" emails);
//   - the form checks (missing fields, bad email, short password, mismatch);
//   - the Change password checks (empty box, short, mismatch, same as before).
// Exits with an error if any check fails.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@/": path.join(root, "src") + path.sep } });
const invites = await jiti.import<typeof import("../src/lib/invites.ts")>(path.join(root, "src/lib/invites.ts"));

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `\n      ${detail}` : ""}`);
}

const list = " Friend.One@Example.com,friend2@example.com ,, ";

console.log("\nReading the list");
check(
  "two emails, tidied (spaces, capitals, empty entries dropped)",
  JSON.stringify([...invites.parseInviteList(list)]) === JSON.stringify(["friend.one@example.com", "friend2@example.com"]),
  JSON.stringify([...invites.parseInviteList(list)]),
);
check("semicolons and new lines also work", invites.parseInviteList("a@example.com;b@example.com\nc@example.com").size === 3);
check("missing setting = empty list", invites.parseInviteList(undefined).size === 0);
check("blank setting = empty list", invites.parseInviteList("   ").size === 0);
check("words that aren't emails are ignored", invites.parseInviteList("none, todo").size === 0);

console.log("\nWho gets in");
check("invited email gets in", invites.isInvited("friend2@example.com", list));
check("capitals and spaces don't matter", invites.isInvited("  FRIEND.ONE@example.COM ", list));
check("someone else is turned away", !invites.isInvited("stranger@example.com", list));
check("near-miss is turned away (missing dot)", !invites.isInvited("friendone@example.com", list));
check("part of an email is turned away", !invites.isInvited("friend2@example", list));
check("longer email containing an invited one is turned away", !invites.isInvited("xfriend2@example.com", list));
check("empty email is turned away", !invites.isInvited("", list));
check("nobody gets in when the list is missing", !invites.isInvited("friend2@example.com", undefined));
check("nobody gets in when the list is blank", !invites.isInvited("friend2@example.com", ""));

console.log("\nForm checks");
const good = "longenough1";
check("good form passes", invites.checkSignUpForm("friend2@example.com", good, good) === null);
check("missing email", invites.checkSignUpForm("", good, good) !== null);
check("missing password", invites.checkSignUpForm("friend2@example.com", "", "") !== null);
check("not an email", invites.checkSignUpForm("friend2", good, good)?.includes("email") === true);
check(
  `password shorter than ${invites.MIN_PASSWORD_LENGTH} characters`,
  invites.checkSignUpForm("friend2@example.com", "short", "short")?.includes("at least") === true,
);
check("passwords don't match", invites.checkSignUpForm("friend2@example.com", good, good + "x")?.includes("match") === true);

console.log("\nChange password checks");
const now = "currentpw1";
check("good change passes", invites.checkPasswordChange(now, good, good) === null);
check("a box left empty", invites.checkPasswordChange("", good, good)?.includes("all three") === true);
check(
  `new password shorter than ${invites.MIN_PASSWORD_LENGTH} characters`,
  invites.checkPasswordChange(now, "short", "short")?.includes("at least") === true,
);
check("new passwords don't match", invites.checkPasswordChange(now, good, good + "x")?.includes("match") === true);
check("new password same as current", invites.checkPasswordChange(good, good, good)?.includes("same") === true);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
if (failures) process.exit(1);
