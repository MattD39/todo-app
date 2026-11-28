-- Push notifications, part 4 (9d): what's already been sent, so nothing is
-- ever sent twice. Purely additive: one new, empty table.

-- CreateTable
CREATE TABLE "SentNotification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (one row per label per person: this is what makes "never twice"
-- hold even if two checks run at the same moment)
CREATE UNIQUE INDEX "SentNotification_userId_key_key" ON "SentNotification"("userId", "key");

-- ─── Locking it down ─────────────────────────────────────────────────────────
-- Same protection as the other tables: the public Data API can't see it, and
-- the app's limited role app_user only reaches the signed-in user's own rows.
ALTER TABLE "SentNotification" ENABLE ROW LEVEL SECURITY;

-- What app_user may do:
--   - read your labels (has this one been sent?);
--   - add one, but only its id, owner and label: the time always comes from
--     the database clock, so nothing can make a label look newer or older;
--   - remove one (a send that failed on every device, so it can be retried,
--     and the 3-day clear-out);
--   - no UPDATE: a label is never edited.
GRANT SELECT, DELETE ON "SentNotification" TO app_user;
GRANT INSERT ("id", "userId", "key") ON "SentNotification" TO app_user;

-- Which rows: only the user named in app.user_id (set per request by runAsUser).
CREATE POLICY "own sent notifications" ON "SentNotification"
  FOR ALL TO app_user
  USING ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid))
  WITH CHECK ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid));

-- Labels are short and plain ("summary:2026-12-01", "reminder:<id>:<date>T<time>").
ALTER TABLE "SentNotification" ADD CONSTRAINT "SentNotification_key_short"
  CHECK (length("key") BETWEEN 1 AND 200);
