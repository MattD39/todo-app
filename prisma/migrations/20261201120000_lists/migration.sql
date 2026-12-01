-- Lists (Feature 2, step 2a). Purely additive: two new, empty tables.
-- Nothing existing is changed, and the app's current code doesn't know these
-- tables exist, so the live site keeps working exactly as before.

-- CreateTable
CREATE TABLE "List" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "List_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListItem" (
    "id" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "addedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tickedAt" TIMESTAMPTZ,

    CONSTRAINT "ListItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (one list per name per person; also finds a person's lists)
CREATE UNIQUE INDEX "List_userId_name_key" ON "List"("userId", "name");

-- CreateIndex (a list's items, in the order they were added)
CREATE INDEX "ListItem_listId_addedAt_idx" ON "ListItem"("listId", "addedAt");

-- AddForeignKey (deleting a list deletes its items)
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_listId_fkey" FOREIGN KEY ("listId") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Locking it down ─────────────────────────────────────────────────────────
-- Same protection as the task tables (see row_level_security).

-- The public Data API can't see either table. New tables already start with
-- no access for anon/authenticated (see lock_public_api); this says so again
-- here, so it doesn't depend on that alone.
REVOKE ALL ON "List", "ListItem" FROM anon, authenticated;

ALTER TABLE "List" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListItem" ENABLE ROW LEVEL SECURITY;

-- What the app's limited role may do: read, add, change and delete (the rules
-- below then decide WHICH rows). Full access to the columns, like tasks:
-- "Undo" after Clear ticked puts items back exactly as they were, including
-- when they were added and ticked.
GRANT SELECT, INSERT, UPDATE, DELETE ON "List", "ListItem" TO app_user;

-- Which rows: only lists owned by the user named in app.user_id (set per
-- request by runAsUser). WITH CHECK stops anyone creating a list for another
-- user or handing one over.
CREATE POLICY "own lists" ON "List"
  FOR ALL TO app_user
  USING ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid))
  WITH CHECK ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid));

-- Items have no userId of their own: they belong to whoever owns their list
-- (the lookup into "List" is itself limited by the rule above). WITH CHECK
-- stops anyone adding to, or moving an item onto, another user's list.
CREATE POLICY "items on own lists" ON "ListItem"
  FOR ALL TO app_user
  USING (EXISTS (SELECT 1 FROM "List" l WHERE l."id" = "ListItem"."listId"
                 AND l."userId" = (select nullif(current_setting('app.user_id', true), '')::uuid)))
  WITH CHECK (EXISTS (SELECT 1 FROM "List" l WHERE l."id" = "ListItem"."listId"
                      AND l."userId" = (select nullif(current_setting('app.user_id', true), '')::uuid)));

-- Sanity limits, so a bad request can't store something empty or huge. Same
-- sizes as a category name (40) and a task title (200).
ALTER TABLE "List" ADD CONSTRAINT "List_name_length"
  CHECK (length(btrim("name")) BETWEEN 1 AND 40);
ALTER TABLE "ListItem" ADD CONSTRAINT "ListItem_text_length"
  CHECK (length(btrim("text")) BETWEEN 1 AND 200);
