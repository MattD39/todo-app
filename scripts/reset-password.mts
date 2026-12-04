// Forgot password, option (a): the owner sets a new password for a tester.
//
//   npm run reset-password -- andrew@example.com
//
// Shows the account, waits for "yes", sets a new random password (four short
// words and a number, easy to read out), signs the account out of all its
// devices (like Settings → "Sign out of all devices", so a lost phone is
// covered too), and shows the new password once. Nothing is saved or logged.
//
// It changes the LIVE account: .env.local points at the same database as the
// live site. It touches only that account's password and sign-ins, never its
// tasks or lists. Uses SUPABASE_SECRET_KEY (the key sign-up already uses).

import { randomInt } from "node:crypto";
import { createInterface } from "node:readline/promises";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const MIN_PASSWORD_LENGTH = 8; // same as sign-up (src/lib/invites.ts); ours are much longer

// Short, common, easy-to-spell words. 4 of about 190 plus a number from 10 to 99
// gives about 37 bits: plenty against guessing, since Supabase limits sign-in
// attempts.
const WORDS = (
  "acorn amber anchor apple arrow aspen autumn badge bamboo banjo barley basil beach berry birch " +
  "blossom bread breeze brick brook bucket butter cabin cactus candle canoe canyon carrot castle cedar " +
  "cherry chess cider cliff clover cloud cobalt comet copper coral cotton crane creek crystal daisy " +
  "delta desert dolphin dragon drum eagle echo ember falcon fern fiddle field flame flint forest " +
  "fossil fox garden garnet ginger glacier globe granite grape harbor hazel heron hill honey horizon " +
  "iris island ivory jade jasmine jelly juniper kayak kettle kite koala lagoon lantern lava lemon " +
  "lilac lime linen lotus magnet mango maple marble meadow melon mint mirror moon moss mountain " +
  "nectar nutmeg oak oasis ocean olive onyx orange orbit otter owl paddle palm panda paper " +
  "parrot peach pearl pebble pepper piano pine planet plum pond poppy prairie pumpkin quartz quill " +
  "rabbit radish rain raven reef ribbon river robin rocket rose ruby saddle saffron sage salmon " +
  "sand satin shell silver sky slate snow sparrow spruce star stone storm sugar summit sun " +
  "swan tango thistle thunder tiger timber topaz tulip tundra turtle valley velvet violet walnut wave " +
  "willow wind winter wolf wren yarrow zebra zinc acorn harvest lighthouse marigold nimbus pine cone"
)
  .split(" ")
  .filter((word, i, all) => /^[a-z]+$/.test(word) && all.indexOf(word) === i);

function newPassword(): string {
  const words = Array.from({ length: 4 }, () => WORDS[randomInt(WORDS.length)]);
  return [...words, String(randomInt(10, 100))].join("-");
}

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email) fail("Type the tester's email after the command, e.g.  npm run reset-password -- andrew@example.com");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`"${email}" doesn't look like an email.`);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !publishableKey || !secretKey || !process.env.DATABASE_URL) {
  fail("Missing settings in .env.local (Supabase URL, keys or DATABASE_URL).");
}

// Find the account (capitals don't matter). Reads only its id and dates.
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const found = await db.query<{ id: string; email: string; created_at: Date; last_sign_in_at: Date | null }>(
  `SELECT id, email, created_at, last_sign_in_at FROM auth.users WHERE lower(email) = $1`,
  [email],
);
await db.end();
if (found.rowCount === 0) fail(`There's no account with that email (${email}). Nothing was changed.`);
if (found.rowCount! > 1) fail(`More than one account matches ${email}. Nothing was changed.`);
const user = found.rows[0];

const day = (d: Date | null) =>
  d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "never";
console.log(`\nAccount: ${user.email}`);
console.log(`Created: ${day(user.created_at)} · Last signed in: ${day(user.last_sign_in_at)}`);
console.log("This changes the password on the LIVE site.");

const ask = createInterface({ input: process.stdin, output: process.stdout });
const answer = (await ask.question("Type yes to set a new password: ")).trim().toLowerCase();
ask.close();
if (answer !== "yes") fail("Cancelled. Nothing was changed.");

// 1. The new password.
const password = newPassword();
if (password.length < MIN_PASSWORD_LENGTH) fail("The new password came out too short. Nothing was changed.");
const admin = createClient(url!, secretKey!, { auth: { persistSession: false, autoRefreshToken: false } });
const { error: setError } = await admin.auth.admin.updateUserById(user.id, { password });
if (setError) fail(`Couldn't set the new password (${setError.message}). Nothing was changed.`);

// 2. Sign out everywhere, the same way Settings → "Sign out of all devices"
// does: sign in once with the new password, then sign out with scope
// "global", which ends every sign-in on that account, this one included.
let signedOut = false;
const asTester = createClient(url!, publishableKey!, { auth: { persistSession: false, autoRefreshToken: false } });
const { error: signInError } = await asTester.auth.signInWithPassword({ email: user.email, password });
if (!signInError) {
  const { error: outError } = await asTester.auth.signOut({ scope: "global" });
  signedOut = !outError;
}

console.log(`\nNew password for ${user.email}:\n\n    ${password}\n`);
console.log(
  signedOut
    ? "Signed out of all their devices. A device that's open right now notices within an hour at most."
    : "The password is set, but signing out their other devices didn't work. They can use Settings → Sign out of all devices after signing in.",
);
console.log("Send it to them privately. It isn't saved anywhere and won't be shown again.\n");
