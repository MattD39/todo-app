// Health check for the notification timer (Phase 9, 9e).
//
// Run with: npm run check:cron
//
// Free and read-only: changes nothing, sends nothing. Shows:
//   - whether the Vault entry "push_check_secret" exists, and whether it's the
//     same key as CRON_SECRET in .env.local (compared by fingerprint: neither
//     key is shown or sent anywhere);
//   - whether the "push-check" timer job exists, its schedule, and whether
//     it's on or paused;
//   - the timer's last few runs, and the check page's answer to each
//     (200 = OK; 401 = key refused; anything else = a problem).
// No task names or personal details are involved.

import { createHash } from "node:crypto";
import pg from "pg";

let problems = 0;
function line(ok: boolean, text: string) {
  if (!ok) problems++;
  console.log(`${ok ? "OK  " : "FAIL"}  ${text}`);
}
const when = (date: Date) => new Date(date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "medium" });

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  // 1. The key in the Vault.
  const secret = await client.query(
    `SELECT encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex') AS fingerprint
     FROM vault.decrypted_secrets WHERE name = 'push_check_secret'`,
  );
  const local = process.env.CRON_SECRET;
  if (!secret.rowCount) {
    line(false, 'Vault: no entry called "push_check_secret" yet');
  } else {
    line(true, 'Vault: "push_check_secret" is there');
    const same = !!local && createHash("sha256").update(local).digest("hex") === secret.rows[0].fingerprint;
    line(same, same ? "Vault key matches CRON_SECRET in .env.local" : "Vault key does NOT match CRON_SECRET in .env.local");
  }

  // 2. The timer job.
  const hasCron = (await client.query(`SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'`)).rowCount;
  if (!hasCron) {
    line(false, "Timer: not set up yet (step 9e's database change hasn't been applied)");
  } else {
    const job = await client.query(`SELECT jobid, schedule, active FROM cron.job WHERE jobname = 'push-check'`);
    if (!job.rowCount) {
      line(false, 'Timer: no "push-check" job');
    } else {
      const { jobid, schedule, active } = job.rows[0];
      line(schedule === "*/5 * * * *", `Timer: "push-check" runs on schedule ${schedule} (every 5 minutes)`);
      line(active, active ? "Timer is ON" : "Timer is PAUSED (npm run cron -- --resume to start it)");

      // 3. Recent runs and the page's answers.
      const runs = await client.query(
        `SELECT status, start_time FROM cron.job_run_details WHERE jobid = $1 ORDER BY start_time DESC LIMIT 5`,
        [jobid],
      );
      const answers = await client.query(
        `SELECT status_code, timed_out, error_msg IS NOT NULL AS errored, created
         FROM net._http_response ORDER BY created DESC LIMIT 5`,
      );
      if (!runs.rowCount) {
        console.log("      No runs yet. The first one happens at the next 5-minute mark (e.g. 3:05, 3:10).");
      } else {
        console.log("\nLast runs of the timer (newest first):");
        for (const run of runs.rows) console.log(`      ${when(run.start_time)}   ${run.status}`);
        console.log("\nThe check page's answers (newest first):");
        if (!answers.rowCount) console.log("      none yet (they appear a few seconds after each run)");
        for (const a of answers.rows) {
          const text =
            a.status_code === 200
              ? "200 OK"
              : a.status_code === 401
                ? "401 key refused (check the Vault key)"
                : a.timed_out
                  ? "timed out"
                  : a.errored
                    ? "couldn't reach the site"
                    : `${a.status_code}`;
          console.log(`      ${when(a.created)}   ${text}`);
        }
        const latest = answers.rows[0];
        if (latest) line(latest.status_code === 200, `Latest answer: ${latest.status_code === 200 ? "OK" : "not OK"}`);
      }
    }
  }
} finally {
  await client.end();
}

console.log(problems ? `\n${problems} problem(s) found.` : "\nAll good.");
process.exit(problems ? 1 : 0);
