// Proof that the database itself keeps each user's data private (Phase 6.5).
//
// Run with: npm run test:rls
//
// Each test acts the way the app does (switches to the app_user role and sets
// app.user_id, like runAsUser in src/lib/db.ts) and then runs queries with NO
// userId filter on purpose — the mistake row level security exists to catch.
//
// Safe to run against the real database: every test runs inside a transaction
// that is always rolled back, so nothing it creates or changes is ever kept.
// It prints no ids, emails or task titles.

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const OTHER_USER = "00000000-0000-4000-8000-000000000001"; // a made-up second user
const NOBODY = "00000000-0000-4000-8000-000000000000"; // a made-up user with no rows

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
let you: string | null = null; // the real user who owns the tasks in the database
// If there are no tasks at all (e.g. a fresh start), "you" is a made-up user
// instead, who gets one task at the start of each test (undone with the rest),
// so these tests never depend on what happens to be in the database.
const MADE_UP_YOU = "00000000-0000-4000-8000-000000000002";
let youAreMadeUp = false;

before(async () => {
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is missing — run this with: npm run test:rls");
  await client.connect();
  // As the owner (which skips the rules), find whose tasks are in the database.
  const { rows } = await client.query(`SELECT "userId" FROM "Task" ORDER BY "createdAt" DESC LIMIT 1`);
  you = rows[0]?.userId ?? null;
  if (!you) {
    you = MADE_UP_YOU;
    youAreMadeUp = true;
  }
});

after(async () => {
  await client.end();
});

// Runs `work` in a transaction that is always rolled back.
async function inThrowawayTransaction(work: () => Promise<void>) {
  await client.query("BEGIN");
  try {
    if (youAreMadeUp) {
      await client.query(
        `INSERT INTO "Task" (id, "userId", title, "updatedAt") VALUES (gen_random_uuid(), $1, 'Your test task', now())`,
        [you],
      );
    }
    await work();
  } finally {
    await client.query("ROLLBACK");
  }
}

// Act as the app does for a signed-in user (null = the app forgot to say who).
async function actAs(userId: string | null) {
  await client.query(`SELECT set_config('role', 'app_user', true), set_config('app.user_id', $1, true)`, [
    userId ?? "",
  ]);
}

// Go back to the owner role (skips the rules), to set up or inspect data.
async function actAsOwner() {
  await client.query(`SELECT set_config('role', 'none', true)`); // "none" = back to the account we connected as
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await client.query(`SELECT count(*)::int AS n FROM (${sql}) AS q`, params);
  return rows[0].n;
}

async function countAll() {
  return {
    tasks: await count(`SELECT 1 FROM "Task"`),
    steps: await count(`SELECT 1 FROM "Subtask"`),
    completions: await count(`SELECT 1 FROM "TaskCompletion"`),
    categories: await count(`SELECT 1 FROM "Category"`),
    claudeUsage: await count(`SELECT 1 FROM "ClaudeUsage"`),
    recentlyDeleted: await count(`SELECT 1 FROM "RecentlyDeleted"`),
    pushDevices: await count(`SELECT 1 FROM "PushDevice"`),
    notificationSettings: await count(`SELECT 1 FROM "NotificationSettings"`),
    sentNotifications: await count(`SELECT 1 FROM "SentNotification"`),
    lists: await count(`SELECT 1 FROM "List"`),
    listItems: await count(`SELECT 1 FROM "ListItem"`),
  };
}

const NOTHING = { tasks: 0, steps: 0, completions: 0, categories: 0, claudeUsage: 0, recentlyDeleted: 0, pushDevices: 0, notificationSettings: 0, sentNotifications: 0, lists: 0, listItems: 0 };

// The database must refuse this statement (by default: because of the row
// rules). A savepoint keeps the refusal from spoiling the rest of the transaction.
async function assertRefused(sql: string, params: unknown[] = [], reason: RegExp = /row-level security/) {
  await client.query("SAVEPOINT attempt");
  try {
    await client.query(sql, params);
    assert.fail(`The database allowed it: ${sql}`);
  } catch (error) {
    assert.match((error as Error).message, reason);
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
  }
}

// Creates a task (with a step, a category and a completion) owned by OTHER_USER.
async function createOtherUsersTask(): Promise<string> {
  await actAsOwner();
  const category = await client.query(
    `INSERT INTO "Category" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'Other user''s category') RETURNING id`,
    [OTHER_USER],
  );
  const task = await client.query(
    `INSERT INTO "Task" (id, "userId", title, "categoryId", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'Other user''s private task', $2, now()) RETURNING id`,
    [OTHER_USER, category.rows[0].id],
  );
  const taskId: string = task.rows[0].id;
  await client.query(`INSERT INTO "Subtask" (id, "taskId", title) VALUES (gen_random_uuid(), $1, 'Their step')`, [
    taskId,
  ]);
  await client.query(
    `INSERT INTO "TaskCompletion" (id, "taskId", "completedOn") VALUES (gen_random_uuid(), $1, current_date)`,
    [taskId],
  );
  return taskId;
}

test("a user with no rows sees nothing, even with no userId filter", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
    assert.deepEqual(await countAll(), NOTHING);
  });
});

test("if the app forgets to say who is signed in, nothing is visible", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(null);
    assert.deepEqual(await countAll(), NOTHING);
  });
});

test("you see exactly your own tasks with no userId filter", async (t) => {
  if (!you) return t.skip("no tasks in the database to compare with");
  await inThrowawayTransaction(async () => {
    const yours = await count(`SELECT 1 FROM "Task" WHERE "userId" = $1`, [you]); // as owner, filtered
    await actAs(you);
    assert.equal(await count(`SELECT 1 FROM "Task"`), yours); // as you, unfiltered
  });
});

test("another user's task, step, completion and category stay invisible to you", async (t) => {
  if (!you) return t.skip("no tasks in the database to compare with");
  await inThrowawayTransaction(async () => {
    const theirTask = await createOtherUsersTask();
    const yoursBefore = await count(`SELECT 1 FROM "Task" WHERE "userId" = $1`, [you]);

    await actAs(you);
    assert.equal(await count(`SELECT 1 FROM "Task" WHERE id = $1`, [theirTask]), 0, "their task");
    assert.equal(await count(`SELECT 1 FROM "Subtask" WHERE "taskId" = $1`, [theirTask]), 0, "their step");
    assert.equal(await count(`SELECT 1 FROM "TaskCompletion" WHERE "taskId" = $1`, [theirTask]), 0, "their tick");
    assert.equal(await count(`SELECT 1 FROM "Category" WHERE "userId" = $1`, [OTHER_USER]), 0, "their category");
    assert.equal(await count(`SELECT 1 FROM "Task"`), yoursBefore, "unfiltered list is only yours");

    // And the other way round: they see only their own task, not yours.
    await actAs(OTHER_USER);
    assert.equal(await count(`SELECT 1 FROM "Task"`), 1);
    assert.equal(await count(`SELECT 1 FROM "Task" WHERE "userId" = $1`, [you]), 0);
  });
});

test("you can't change or delete another user's rows", async (t) => {
  if (!you) return t.skip("no tasks in the database to compare with");
  await inThrowawayTransaction(async () => {
    const theirTask = await createOtherUsersTask();

    await actAs(you);
    const changed = await client.query(`UPDATE "Task" SET title = 'changed' WHERE id = $1`, [theirTask]);
    const deleted = await client.query(`DELETE FROM "Task" WHERE id = $1`, [theirTask]);
    const stepChanged = await client.query(`UPDATE "Subtask" SET done = true WHERE "taskId" = $1`, [theirTask]);
    assert.equal(changed.rowCount, 0, "update");
    assert.equal(deleted.rowCount, 0, "delete");
    assert.equal(stepChanged.rowCount, 0, "step update");

    await actAsOwner();
    const { rows } = await client.query(`SELECT title FROM "Task" WHERE id = $1`, [theirTask]);
    assert.equal(rows[0]?.title, "Other user's private task", "their task is untouched");
  });
});

test("you can't create rows for another user or hand yours over", async (t) => {
  if (!you) return t.skip("no tasks in the database to compare with");
  await inThrowawayTransaction(async () => {
    const theirTask = await createOtherUsersTask();

    await actAs(you);
    await assertRefused(
      `INSERT INTO "Task" (id, "userId", title, "updatedAt") VALUES (gen_random_uuid(), $1, 'sneaky', now())`,
      [OTHER_USER],
    );
    await assertRefused(`INSERT INTO "Subtask" (id, "taskId", title) VALUES (gen_random_uuid(), $1, 'sneaky')`, [
      theirTask,
    ]);
    await assertRefused(
      `INSERT INTO "TaskCompletion" (id, "taskId", "completedOn") VALUES (gen_random_uuid(), $1, current_date)`,
      [theirTask],
    );
    await assertRefused(`INSERT INTO "Category" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'sneaky')`, [
      OTHER_USER,
    ]);
    await assertRefused(`UPDATE "Task" SET "userId" = $1 WHERE "userId" = $2`, [OTHER_USER, you]);
  });
});

// ─── The Claude usage table (Phase 7 Step 5): the limits can't be dodged ─────

test("another user's Claude usage stays invisible, and you can't add usage for them", async () => {
  await inThrowawayTransaction(async () => {
    await actAsOwner();
    await client.query(`INSERT INTO "ClaudeUsage" (id, "userId", feature) VALUES (gen_random_uuid(), $1, 'chat')`, [
      OTHER_USER,
    ]);

    await actAs(NOBODY); // "you": a made-up user
    assert.equal(await count(`SELECT 1 FROM "ClaudeUsage"`), 0, "their usage is invisible");
    const changed = await client.query(`UPDATE "ClaudeUsage" SET "inputTokens" = 5 WHERE "userId" = $1`, [OTHER_USER]);
    assert.equal(changed.rowCount, 0, "their usage can't be changed");
    await assertRefused(`INSERT INTO "ClaudeUsage" (id, "userId", feature) VALUES (gen_random_uuid(), $1, 'chat')`, [
      OTHER_USER,
    ]);
  });
});

test("you can't un-count, back-date or hand over your own Claude usage", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
    // What the app does: only id, owner and feature; the time comes from the database.
    const { rows } = await client.query(
      `INSERT INTO "ClaudeUsage" (id, "userId", feature) VALUES (gen_random_uuid(), $1, 'ask') RETURNING id`,
      [NOBODY],
    );
    const id = rows[0].id;
    const denied = /permission denied/;

    await assertRefused(`DELETE FROM "ClaudeUsage" WHERE id = $1`, [id], denied); // un-count it
    await assertRefused(`UPDATE "ClaudeUsage" SET "startedAt" = now() - interval '2 days' WHERE id = $1`, [id], denied);
    await assertRefused(`UPDATE "ClaudeUsage" SET "userId" = $1 WHERE id = $2`, [OTHER_USER, id], denied);
    await assertRefused(`UPDATE "ClaudeUsage" SET feature = 'chat' WHERE id = $1`, [id], denied);
    await assertRefused(
      `INSERT INTO "ClaudeUsage" (id, "userId", feature, "startedAt")
       VALUES (gen_random_uuid(), $1, 'ask', now() - interval '2 days')`,
      [NOBODY],
      denied,
    );
    await assertRefused(`UPDATE "ClaudeUsage" SET "costUsd" = -1 WHERE id = $1`, [id], /check constraint/);

    // Filling in the result is allowed (that's how the cost gets saved).
    const finished = await client.query(
      `UPDATE "ClaudeUsage" SET "finishedAt" = now(), "inputTokens" = 10, "outputTokens" = 5, "costUsd" = 0.0001
       WHERE id = $1`,
      [id],
    );
    assert.equal(finished.rowCount, 1);
  });
});

// ─── Recently deleted (the bin in Settings) ──────────────────────────────────

const BIN_COPY = JSON.stringify({ title: "Private gift idea" });

test("another user's recently deleted tasks stay invisible, and you can't remove or add theirs", async () => {
  await inThrowawayTransaction(async () => {
    await actAsOwner();
    const { rows } = await client.query(
      `INSERT INTO "RecentlyDeleted" (id, "userId", copy) VALUES (gen_random_uuid(), $1, $2) RETURNING id`,
      [OTHER_USER, BIN_COPY],
    );
    const theirs = rows[0].id;

    await actAs(NOBODY); // "you": a made-up user
    assert.equal(await count(`SELECT 1 FROM "RecentlyDeleted"`), 0, "their bin is invisible");
    const deleted = await client.query(`DELETE FROM "RecentlyDeleted" WHERE id = $1`, [theirs]);
    assert.equal(deleted.rowCount, 0, "their item can't be removed (Delete forever / Empty bin)");
    await assertRefused(`INSERT INTO "RecentlyDeleted" (id, "userId", copy) VALUES (gen_random_uuid(), $1, $2)`, [
      OTHER_USER,
      BIN_COPY,
    ]);

    await actAsOwner();
    assert.equal(await count(`SELECT 1 FROM "RecentlyDeleted" WHERE id = $1`, [theirs]), 1, "theirs is untouched");
  });
});

test("you can bin and remove your own, but not back-date, edit or hand one over", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
    // What the app does: only id, owner and copy; the time comes from the database.
    const { rows } = await client.query(
      `INSERT INTO "RecentlyDeleted" (id, "userId", copy) VALUES (gen_random_uuid(), $1, $2) RETURNING id`,
      [NOBODY, BIN_COPY],
    );
    const id = rows[0].id;
    const denied = /permission denied/;
    assert.equal(await count(`SELECT 1 FROM "RecentlyDeleted"`), 1, "you see your own");

    await assertRefused(
      `INSERT INTO "RecentlyDeleted" (id, "userId", copy, "deletedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
      [NOBODY, BIN_COPY],
      denied,
    );
    await assertRefused(`UPDATE "RecentlyDeleted" SET "deletedAt" = now() WHERE id = $1`, [id], denied);
    await assertRefused(`UPDATE "RecentlyDeleted" SET copy = '{}' WHERE id = $1`, [id], denied);
    await assertRefused(`UPDATE "RecentlyDeleted" SET "userId" = $1 WHERE id = $2`, [OTHER_USER, id], denied);
    await assertRefused(
      `INSERT INTO "RecentlyDeleted" (id, "userId", copy) VALUES (gen_random_uuid(), $1, '[1, 2]')`,
      [NOBODY],
      /check constraint/,
    );

    const removed = await client.query(`DELETE FROM "RecentlyDeleted" WHERE id = $1`, [id]);
    assert.equal(removed.rowCount, 1, "Delete forever works on your own");
  });
});

// ─── Notification devices (Settings → Notifications) ─────────────────────────

const ADDRESS = "https://web.push.apple.com/made-up-test-address";
const ADD_DEVICE = `INSERT INTO "PushDevice" (id, "userId", endpoint, p256dh, auth)
  VALUES (gen_random_uuid(), $1, $2, 'testkey', 'testauth') RETURNING id`;

test("another user's notification devices stay invisible, and you can't remove, add or send to theirs", async () => {
  await inThrowawayTransaction(async () => {
    await actAsOwner();
    const { rows } = await client.query(ADD_DEVICE, [OTHER_USER, ADDRESS]);
    const theirs = rows[0].id;

    await actAs(NOBODY);
    assert.equal(await count(`SELECT 1 FROM "PushDevice"`), 0, "their devices are invisible (so nothing can be sent to them)");
    const deleted = await client.query(`DELETE FROM "PushDevice" WHERE id = $1`, [theirs]);
    assert.equal(deleted.rowCount, 0, "their device can't be turned off");
    await assertRefused(ADD_DEVICE, [OTHER_USER, "https://web.push.apple.com/another"]);

    await actAsOwner();
    assert.equal(await count(`SELECT 1 FROM "PushDevice" WHERE id = $1`, [theirs]), 1, "theirs is untouched");
  });
});

test("you can turn your own device on and off, but not edit, back-date or hand one over", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
    const { rows } = await client.query(ADD_DEVICE, [NOBODY, ADDRESS]);
    const id = rows[0].id;
    const denied = /permission denied/;
    assert.equal(await count(`SELECT 1 FROM "PushDevice"`), 1, "you see your own");

    await assertRefused(`UPDATE "PushDevice" SET endpoint = $1 WHERE id = $2`, [ADDRESS + "2", id], denied);
    await assertRefused(`UPDATE "PushDevice" SET "userId" = $1 WHERE id = $2`, [OTHER_USER, id], denied);
    await assertRefused(
      `INSERT INTO "PushDevice" (id, "userId", endpoint, p256dh, auth, "createdAt")
       VALUES (gen_random_uuid(), $1, $2, 'k', 'a', now())`,
      [NOBODY, ADDRESS + "3"],
      denied,
    );
    await assertRefused(ADD_DEVICE, [NOBODY, "http://not-secure.example/x"], /check constraint/);

    const removed = await client.query(`DELETE FROM "PushDevice" WHERE id = $1`, [id]);
    assert.equal(removed.rowCount, 1, "Turn off works on your own");
  });
});

// ─── Notification choices (Settings → Notifications) ─────────────────────────

// The app's own save (saveChoices in src/lib/notification-settings.ts), word
// for word, so this proves the app's real statement works under the rules.
const SAVE_CHOICES = `INSERT INTO "NotificationSettings"
    ("userId", "morningSummary", "summaryTime", "reminders", "reminderMinutes", "showTaskNames", "quietHours", "quietStart", "quietEnd")
  VALUES ($1::uuid, $2, $4, true, $3, false, false, '22:00', '07:00')
  ON CONFLICT ("userId") DO UPDATE SET
    "morningSummary" = EXCLUDED."morningSummary",
    "summaryTime" = EXCLUDED."summaryTime",
    "reminders" = EXCLUDED."reminders",
    "reminderMinutes" = EXCLUDED."reminderMinutes",
    "showTaskNames" = EXCLUDED."showTaskNames",
    "quietHours" = EXCLUDED."quietHours",
    "quietStart" = EXCLUDED."quietStart",
    "quietEnd" = EXCLUDED."quietEnd"`;

test("another user's notification choices stay invisible, and you can't change or take over theirs", async () => {
  await inThrowawayTransaction(async () => {
    await actAsOwner();
    await client.query(SAVE_CHOICES, [OTHER_USER, true, 15, "09:00"]);

    await actAs(NOBODY);
    assert.equal(await count(`SELECT 1 FROM "NotificationSettings"`), 0, "their choices are invisible");
    const changed = await client.query(`UPDATE "NotificationSettings" SET "morningSummary" = false`);
    assert.equal(changed.rowCount, 0, "their choices can't be changed");
    await assertRefused(SAVE_CHOICES, [OTHER_USER, false, 60, "09:00"]); // saving "as" them

    await actAsOwner();
    const { rows } = await client.query(`SELECT "morningSummary", "reminderMinutes" FROM "NotificationSettings" WHERE "userId" = $1`, [OTHER_USER]);
    assert.deepEqual(rows[0], { morningSummary: true, reminderMinutes: 15 }, "theirs is untouched");
  });
});

test("you can save and change your own choices, but not hand them over, delete them or save bad values", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
    await client.query(SAVE_CHOICES, [NOBODY, true, 15, "09:00"]); // first save adds the row
    await client.query(SAVE_CHOICES, [NOBODY, false, 30, "08:00"]); // a later save changes it
    const { rows } = await client.query(`SELECT "morningSummary", "reminderMinutes", "summaryTime" FROM "NotificationSettings"`);
    assert.deepEqual(rows, [{ morningSummary: false, reminderMinutes: 30, summaryTime: "08:00" }], "one row, with the latest choices");

    const denied = /permission denied/;
    await assertRefused(`UPDATE "NotificationSettings" SET "userId" = $1`, [OTHER_USER], denied);
    await assertRefused(`DELETE FROM "NotificationSettings"`, [], denied);
    await assertRefused(SAVE_CHOICES, [NOBODY, true, 10, "09:00"], /check constraint/); // 10 minutes isn't a choice
    await assertRefused(SAVE_CHOICES, [NOBODY, true, 15, "08:03"], /check constraint/); // not a 5-minute step
    await assertRefused(`UPDATE "NotificationSettings" SET "quietStart" = '23:44'`, [], /check constraint/); // quiet hours too
    await assertRefused(
      `UPDATE "NotificationSettings" SET "quietStart" = '07:00', "quietEnd" = '07:00'`,
      [],
      /check constraint/,
    );
  });
});

// ─── What's been sent (the server's notification check) ──────────────────────

// The app's own "record as sent" (claim in src/lib/push-run.ts), word for word.
const CLAIM = `INSERT INTO "SentNotification" ("id", "userId", "key")
    VALUES (gen_random_uuid(), $1::uuid, $2)
    ON CONFLICT ("userId", "key") DO NOTHING`;

test("another user's sent labels stay invisible, and you can't add or remove theirs", async () => {
  await inThrowawayTransaction(async () => {
    await actAsOwner();
    await client.query(CLAIM, [OTHER_USER, "summary:2026-12-01"]);

    await actAs(NOBODY);
    assert.equal(await count(`SELECT 1 FROM "SentNotification"`), 0, "their labels are invisible");
    const removed = await client.query(`DELETE FROM "SentNotification"`);
    assert.equal(removed.rowCount, 0, "theirs can't be removed");
    await assertRefused(CLAIM, [OTHER_USER, "summary:2026-12-02"]);

    await actAsOwner();
    assert.equal(await count(`SELECT 1 FROM "SentNotification" WHERE "userId" = $1`, [OTHER_USER]), 1, "theirs is untouched");
  });
});

test("you can record and remove your own sent labels, once each, but not edit or back-date them", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
    const first = await client.query(CLAIM, [NOBODY, "reminder:x:2026-12-01T14:00"]);
    const again = await client.query(CLAIM, [NOBODY, "reminder:x:2026-12-01T14:00"]);
    assert.equal(first.rowCount, 1, "recorded");
    assert.equal(again.rowCount, 0, "the same label can't be recorded twice (this is what stops doubles)");

    const denied = /permission denied/;
    await assertRefused(`UPDATE "SentNotification" SET key = 'other'`, [], denied);
    await assertRefused(`UPDATE "SentNotification" SET "userId" = $1`, [OTHER_USER], denied);
    await assertRefused(
      `INSERT INTO "SentNotification" (id, "userId", key, "sentAt") VALUES (gen_random_uuid(), $1, 'k', now() - interval '9 days')`,
      [NOBODY],
      denied,
    );
    const removed = await client.query(`DELETE FROM "SentNotification"`);
    assert.equal(removed.rowCount, 1, "you can remove your own (retry, clear-out)");
  });
});

// ─── Lists (Feature 2, step 2a) ──────────────────────────────────────────────

// Creates a list with one item owned by OTHER_USER. Returns both ids.
async function createOtherUsersList(): Promise<{ listId: string; itemId: string }> {
  await actAsOwner();
  const list = await client.query(
    `INSERT INTO "List" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'Their groceries') RETURNING id`,
    [OTHER_USER],
  );
  const listId: string = list.rows[0].id;
  const item = await client.query(
    `INSERT INTO "ListItem" (id, "listId", text) VALUES (gen_random_uuid(), $1, 'Their milk') RETURNING id`,
    [listId],
  );
  return { listId, itemId: item.rows[0].id };
}

test("another user's lists and items stay invisible, and you can't change or delete them", async () => {
  await inThrowawayTransaction(async () => {
    const { listId, itemId } = await createOtherUsersList();

    await actAs(you);
    assert.equal(await count(`SELECT 1 FROM "List" WHERE id = $1`, [listId]), 0, "their list");
    assert.equal(await count(`SELECT 1 FROM "ListItem" WHERE id = $1`, [itemId]), 0, "their item");
    assert.equal(await count(`SELECT 1 FROM "List" WHERE "userId" = $1`, [OTHER_USER]), 0, "any of their lists");

    const renamed = await client.query(`UPDATE "List" SET name = 'changed' WHERE id = $1`, [listId]);
    const ticked = await client.query(`UPDATE "ListItem" SET "tickedAt" = now() WHERE id = $1`, [itemId]);
    const itemDeleted = await client.query(`DELETE FROM "ListItem" WHERE id = $1`, [itemId]);
    const listDeleted = await client.query(`DELETE FROM "List" WHERE id = $1`, [listId]);
    assert.equal(renamed.rowCount, 0, "rename");
    assert.equal(ticked.rowCount, 0, "tick");
    assert.equal(itemDeleted.rowCount, 0, "delete item");
    assert.equal(listDeleted.rowCount, 0, "delete list");

    // And the other way round: they see their own list and item, nothing of yours.
    await actAs(OTHER_USER);
    assert.equal(await count(`SELECT 1 FROM "List"`), 1, "they see only their list");
    assert.equal(await count(`SELECT 1 FROM "ListItem"`), 1, "they see only their item");

    await actAsOwner();
    const { rows } = await client.query(
      `SELECT l.name, i."tickedAt" FROM "List" l JOIN "ListItem" i ON i."listId" = l.id WHERE l.id = $1`,
      [listId],
    );
    assert.equal(rows[0]?.name, "Their groceries", "their list is untouched");
    assert.equal(rows[0]?.tickedAt, null, "their item is still not ticked");
  });
});

test("you can't make lists for another user, add to their list, or move yours to them", async () => {
  await inThrowawayTransaction(async () => {
    const { listId: theirList } = await createOtherUsersList();

    await actAs(you);
    await assertRefused(`INSERT INTO "List" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'sneaky')`, [
      OTHER_USER,
    ]);
    await assertRefused(`INSERT INTO "ListItem" (id, "listId", text) VALUES (gen_random_uuid(), $1, 'sneaky')`, [
      theirList,
    ]);

    // Your own list and item, then try to hand them over.
    const mine = await client.query(
      `INSERT INTO "List" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'My test list') RETURNING id`,
      [you],
    );
    const myList: string = mine.rows[0].id;
    await client.query(`INSERT INTO "ListItem" (id, "listId", text) VALUES (gen_random_uuid(), $1, 'My item')`, [
      myList,
    ]);
    await assertRefused(`UPDATE "List" SET "userId" = $1 WHERE id = $2`, [OTHER_USER, myList]);
    await assertRefused(`UPDATE "ListItem" SET "listId" = $1 WHERE "listId" = $2`, [theirList, myList]);
  });
});

test("you can make, rename, tick and delete your own lists and items, within the size limits", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(you);
    const list = await client.query(
      `INSERT INTO "List" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'My test list') RETURNING id`,
      [you],
    );
    const listId: string = list.rows[0].id;
    const item = await client.query(
      `INSERT INTO "ListItem" (id, "listId", text) VALUES (gen_random_uuid(), $1, 'Milk') RETURNING id`,
      [listId],
    );
    const itemId: string = item.rows[0].id;

    assert.equal((await client.query(`UPDATE "List" SET name = 'Renamed' WHERE id = $1`, [listId])).rowCount, 1);
    assert.equal((await client.query(`UPDATE "ListItem" SET "tickedAt" = now() WHERE id = $1`, [itemId])).rowCount, 1);
    assert.equal((await client.query(`UPDATE "ListItem" SET "tickedAt" = null WHERE id = $1`, [itemId])).rowCount, 1);

    // The same name twice isn't allowed (exact spelling; the app catches near-copies).
    await assertRefused(
      `INSERT INTO "List" (id, "userId", name) VALUES (gen_random_uuid(), $1, 'Renamed')`,
      [you],
      /unique/,
    );
    // Empty or too long is refused.
    await assertRefused(`INSERT INTO "List" (id, "userId", name) VALUES (gen_random_uuid(), $1, '   ')`, [you], /List_name_length/);
    await assertRefused(`UPDATE "List" SET name = repeat('x', 41) WHERE id = $1`, [listId], /List_name_length/);
    await assertRefused(`INSERT INTO "ListItem" (id, "listId", text) VALUES (gen_random_uuid(), $1, '')`, [listId], /ListItem_text_length/);
    await assertRefused(`UPDATE "ListItem" SET text = repeat('x', 201) WHERE id = $1`, [itemId], /ListItem_text_length/);

    // Deleting the list takes its items with it.
    assert.equal((await client.query(`DELETE FROM "List" WHERE id = $1`, [listId])).rowCount, 1);
    await actAsOwner();
    assert.equal(await count(`SELECT 1 FROM "ListItem" WHERE id = $1`, [itemId]), 0, "its item went too");
  });
});

test("the switch to app_user ends with the transaction", async () => {
  await inThrowawayTransaction(async () => {
    await actAs(NOBODY);
  });
  const { rows } = await client.query(`SELECT current_user AS role, current_setting('app.user_id', true) AS uid`);
  assert.notEqual(rows[0].role, "app_user");
  assert.ok(!rows[0].uid, "no user id left behind");
});

test("the public web API (Supabase Data API) is still locked", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  assert.ok(url && key, "Supabase URL or publishable key is missing from .env.local");
  for (const table of ["Task", "Subtask", "TaskCompletion", "Category", "ClaudeUsage", "RecentlyDeleted", "List", "ListItem"]) {
    const response: Response = await fetch(`${url}/rest/v1/${table}?select=*`, { headers: { apikey: key } });
    assert.equal(response.status, 401, table);
  }
});
