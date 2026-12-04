import { checkCronSecret } from "@/lib/cron-secret";
import { runPushCheck } from "@/lib/push-run";

// The secret page that runs the notification check (Phase 9, 9d). The timer
// (Supabase Cron, step 9e) calls it every 5 minutes; npm run push:run calls
// it by hand for testing.
//
// Only a request carrying the secret key (CRON_SECRET) gets in (the check is
// shared with the warm-up page, src/lib/cron-secret.ts):
//   Authorization: Bearer <CRON_SECRET>
// It answers with counts only, never task names or message text, except a dry
// run on the computer (never on the live site), which lists what would be sent.
//
// Optional JSON body: { "dryRun": true } to send and record nothing, and, on
// the computer only, { "at": "<ISO time>" } to pretend it's another time.

export async function POST(request: Request) {
  const access = checkCronSecret(request.headers.get("authorization"));
  if (access === "not-set") {
    console.error("CRON_SECRET is not set, so the notification check can't run.");
    return Response.json({ error: "Not set up" }, { status: 503 });
  }
  if (access === "refused") {
    return Response.json({ error: "Not allowed" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const onComputer = process.env.NODE_ENV !== "production";
  const dryRun = body?.dryRun === true;
  let at = new Date();
  if (onComputer && typeof body?.at === "string") {
    const pretend = new Date(body.at);
    if (Number.isNaN(pretend.getTime())) return Response.json({ error: "That time isn't valid" }, { status: 400 });
    at = pretend;
  }

  const result = await runPushCheck({ at, dryRun });
  const { wouldSend, ...counts } = result;
  return Response.json({
    at: at.toISOString(),
    dryRun,
    ...counts,
    // What a dry run would send (with message text), on the computer only.
    ...(dryRun && onComputer
      ? { wouldSend: wouldSend.map(({ kind, title, body, url, devices }) => ({ kind, title, body, url, devices })) }
      : {}),
  });
}
