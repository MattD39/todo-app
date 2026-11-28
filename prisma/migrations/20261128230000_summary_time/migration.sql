-- Push notifications (9b2): choose when the daily summary comes.
-- Purely additive: one new column that starts at 9:00 for everyone (the time
-- it was fixed at before), so nothing anyone sees changes until they pick a
-- different time.

-- AlterTable
ALTER TABLE "NotificationSettings" ADD COLUMN "summaryTime" TEXT NOT NULL DEFAULT '09:00';

-- Same rules as the other choices: app_user may set it when saving choices
-- for the first time, and change it later (permissions are given column by
-- column, so a new column needs its own).
GRANT INSERT ("summaryTime"), UPDATE ("summaryTime") ON "NotificationSettings" TO app_user;

-- Always a real time on a 5-minute step (the server checks every 5 minutes),
-- e.g. 08:00 or 08:05, never 08:03.
ALTER TABLE "NotificationSettings" ADD CONSTRAINT "NotificationSettings_summary_time"
  CHECK ("summaryTime" ~ '^([01][0-9]|2[0-3]):[0-5][05]$');
