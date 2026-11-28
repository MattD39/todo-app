-- Push notifications, part 2 (9b): each person's notification choices.
-- Purely additive: one new, empty table. Nothing existing is changed.

-- CreateTable
CREATE TABLE "NotificationSettings" (
    "userId" UUID NOT NULL,
    "morningSummary" BOOLEAN NOT NULL DEFAULT true,
    "reminders" BOOLEAN NOT NULL DEFAULT true,
    "reminderMinutes" INTEGER NOT NULL DEFAULT 15,
    "showTaskNames" BOOLEAN NOT NULL DEFAULT false,
    "quietHours" BOOLEAN NOT NULL DEFAULT false,
    "quietStart" TEXT NOT NULL DEFAULT '22:00',
    "quietEnd" TEXT NOT NULL DEFAULT '07:00',

    CONSTRAINT "NotificationSettings_pkey" PRIMARY KEY ("userId")
);

-- ─── Locking it down ─────────────────────────────────────────────────────────
-- Same protection as the other tables: the public Data API can't see it (new
-- tables start with no grants for anon/authenticated), and the app's limited
-- role app_user only reaches the signed-in user's own row.
ALTER TABLE "NotificationSettings" ENABLE ROW LEVEL SECURITY;

-- What app_user may do: read your choices, save them the first time, and
-- change them later. The owner (userId) can never be changed, and there's no
-- DELETE: switching everything off is just a saved choice.
GRANT SELECT ON "NotificationSettings" TO app_user;
GRANT INSERT ("userId", "morningSummary", "reminders", "reminderMinutes", "showTaskNames", "quietHours", "quietStart", "quietEnd")
  ON "NotificationSettings" TO app_user;
GRANT UPDATE ("morningSummary", "reminders", "reminderMinutes", "showTaskNames", "quietHours", "quietStart", "quietEnd")
  ON "NotificationSettings" TO app_user;

-- Which row: only the user named in app.user_id (set per request by runAsUser).
CREATE POLICY "own notification settings" ON "NotificationSettings"
  FOR ALL TO app_user
  USING ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid))
  WITH CHECK ("userId" = (select nullif(current_setting('app.user_id', true), '')::uuid));

-- The same rules the app checks, kept by the database too.
ALTER TABLE "NotificationSettings" ADD CONSTRAINT "NotificationSettings_reminder_minutes"
  CHECK ("reminderMinutes" IN (5, 15, 30, 60));
ALTER TABLE "NotificationSettings" ADD CONSTRAINT "NotificationSettings_quiet_times"
  CHECK ("quietStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     AND "quietEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     AND "quietStart" <> "quietEnd");
