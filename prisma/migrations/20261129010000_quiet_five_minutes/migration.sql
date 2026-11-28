-- Push notifications (9b3): quiet hours are always on 5-minute steps, like
-- the summary time. The new time wheel only offers 00, 05 … 55, and the
-- server checks every 5 minutes, so a time like 23:44 does nothing useful.
--
-- Adds a rule only: no data is changed. Every saved quiet time was already on
-- a 5-minute step when this was written (checked first), so the rule applies
-- cleanly. If one weren't, the database would refuse to add the rule and
-- nothing at all would change.
ALTER TABLE "NotificationSettings" ADD CONSTRAINT "NotificationSettings_quiet_five_minutes"
  CHECK ("quietStart" ~ '^([01][0-9]|2[0-3]):[0-5][05]$' AND "quietEnd" ~ '^([01][0-9]|2[0-3]):[0-5][05]$');
