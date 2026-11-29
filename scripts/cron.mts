// The off switch for the notification timer (Phase 9, 9e).
//
//   npm run cron -- --pause     stop the timer: no notifications for anyone until resumed
//   npm run cron -- --resume    start it again (the next check runs at the next 5-minute mark)
//   npm run cron                just say whether it's on or paused
//
// Only switches the Supabase Cron job "push-check" on or off; nothing else
// changes. Anything that fell due while paused is skipped, not sent later
// (unless it's still within its window when the timer resumes).

import pg from "pg";

const pause = process.argv.includes("--pause");
const resume = process.argv.includes("--resume");
if (pause && resume) {
  console.error("Use either --pause or --resume, not both.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const hasCron = await client.query(`SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'`);
  if (!hasCron.rowCount) {
    console.log("The timer isn't set up yet (step 9e's database change hasn't been applied).");
    process.exit(1);
  }
  const job = await client.query(`SELECT jobid, active FROM cron.job WHERE jobname = 'push-check'`);
  if (!job.rowCount) {
    console.log('There\'s no "push-check" timer job.');
    process.exit(1);
  }
  const { jobid, active } = job.rows[0];
  if (pause || resume) {
    await client.query(`SELECT cron.alter_job($1, active := $2)`, [jobid, resume]);
    console.log(
      resume
        ? "Timer resumed: the notification check runs every 5 minutes again."
        : "Timer paused: no notifications will be sent until you run  npm run cron -- --resume",
    );
  } else {
    console.log(active ? "The timer is ON (every 5 minutes)." : "The timer is PAUSED.");
  }
} finally {
  await client.end();
}
