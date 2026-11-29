-- Push notifications, part 5 (9e): the timer. Every 5 minutes, Supabase opens
-- the live site's secret check page (src/app/api/push/run/route.ts), exactly
-- like `npm run push:run -- --live` does by hand.
--
-- Changes no data and no tables of the app's own. It switches on two of
-- Supabase's built-in tools and adds one timer job:
--   - pg_cron: runs a job on a schedule ("*/5 * * * *" = every 5 minutes);
--   - pg_net: lets that job send a web request.
--
-- The secret key is NOT in this file: the job reads it from Supabase Vault
-- (entry "push_check_secret", added by hand in the dashboard) each time it
-- runs. If the entry is missing, the page simply refuses the request.
--
-- To pause or resume: npm run cron -- --pause / --resume.
-- To remove completely: SELECT cron.unschedule('push-check');

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- The page only accepts a POST carrying "Authorization: Bearer <key>"
-- (a browser visit, a GET, gets 405). net.http_post sends exactly that.
-- 20 seconds before giving up, so a slow moment isn't counted as a failure.
SELECT cron.schedule(
  'push-check',
  '*/5 * * * *',
  $job$
  SELECT net.http_post(
    url := 'https://mattd-tasks.vercel.app/api/push/run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_check_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $job$
);
