-- Faster loading, part 2 (2d-1): the warm-up timer. Every 4 minutes,
-- Supabase opens the live site's warm-up page (src/app/warm-up/page.tsx),
-- so the code behind the screens and its database connection stay awake.
-- Measured Dec 4: asleep after 7+ minutes of quiet (first open ~2 s), still
-- awake after 4 (0.4-0.55 s), so 4 minutes keeps it inside the awake range.
--
-- Changes no data and no tables of the app's own. pg_cron and pg_net are
-- already switched on (step 9e, push-check); this only adds one timer job.
--
-- The secret key is NOT in this file: like push-check, the job reads it from
-- Supabase Vault (entry "push_check_secret", the same CRON_SECRET) each time.
-- Without the key the page answers "not found" and does nothing.
--
-- The page is a normal page, so the job sends a GET (net.http_get) with
-- "Authorization: Bearer <key>". 10 seconds before giving up: a cold start
-- takes about 2.
--
-- To pause:  SELECT cron.alter_job((SELECT jobid FROM cron.job WHERE jobname = 'warm-up'), active := false);
-- To remove: SELECT cron.unschedule('warm-up');

SELECT cron.schedule(
  'warm-up',
  '*/4 * * * *',
  $job$
  SELECT net.http_get(
    url := 'https://mattd-tasks.vercel.app/warm-up',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_check_secret')
    ),
    timeout_milliseconds := 10000
  );
  $job$
);
