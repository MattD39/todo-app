-- Push notifications, part 1 (9a). Purely additive: one new, empty table.
-- Nothing existing is changed, so the live site keeps working as before.

-- CreateTable
CREATE TABLE "PushDevice" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (one row per device per person; also finds a person's devices)
CREATE UNIQUE INDEX "PushDevice_userId_endpoint_key" ON "PushDevice"("userId", "endpoint");

-- ─── Locking it down ─────────────────────────────────────────────────────────
-- Same protection as the other tables (see row_level_security): the public
-- Data API can't see it (new tables start with no grants for anon/authenticated,
-- see lock_public_api), and the app's limited role app_user only reaches the
-- signed-in user's own rows.
ALTER TABLE "PushDevice" ENABLE ROW LEVEL SECURITY;

-- What app_user may do:
--   - see your own devices (is this one turned on? send a test to it);
--   - add one, but only its id, owner, address and keys: the time it was
--     added always comes from the database clock;
--   - remove one (Turn off, signing out, a device the push service says is gone);
--   - no UPDATE: turning on again replaces the row instead of editing it.
GRANT SELECT, DELETE ON "PushDevice" TO app_user;
GRANT INSERT ("id", "userId", "endpoint", "p256dh", "auth") ON "PushDevice" TO app_user;

-- Which rows: only the user named in app.user_id (set per request by runAsUser).
CREATE POLICY "own push devices" ON "PushDevice"
  FOR ALL TO app_user
  USING ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid))
  WITH CHECK ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid));

-- Sanity limits, so a bad request can't store something huge or odd. Real
-- addresses are https links of a few hundred characters; keys are short.
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_endpoint_https"
  CHECK ("endpoint" LIKE 'https://%' AND length("endpoint") <= 1000);
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_keys_short"
  CHECK (length("p256dh") BETWEEN 1 AND 200 AND length("auth") BETWEEN 1 AND 100);
