-- Lists step 3a: each item gets a place in its list ("position"), so items
-- can later be dragged into your own order. Smaller = higher up.
--
-- Safe for the live site: the new column fills itself in, so the code that's
-- live now (which doesn't know about it) keeps working, and the items it adds
-- land at the bottom once the new code is live.

-- 1. The new column. A new item gets the moment it was added, in
--    microseconds since 1970 (clock_timestamp, not now(), so several items
--    added in one go still get different numbers, in the order they were
--    added). Float: whole numbers this size are stored exactly.
ALTER TABLE "ListItem"
  ADD COLUMN "position" DOUBLE PRECISION NOT NULL
  DEFAULT (extract(epoch from clock_timestamp()) * 1000000);

-- 2. Existing items: their place is when they were added, so every list
--    keeps exactly the order it has now.
UPDATE "ListItem" SET "position" = extract(epoch from "addedAt") * 1000000;

-- 3. Load a list's items in their order (replaces the "by added time" index).
DROP INDEX "ListItem_listId_addedAt_idx";
CREATE INDEX "ListItem_listId_position_idx" ON "ListItem"("listId", "position");

-- No change to who can see what: the row rules ("items on own lists") and the
-- app role's access (all columns) already cover the new column.
