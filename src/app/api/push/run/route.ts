import { timingSafeEqual } from "node:crypto";
import { runPushCheck } from "@/lib/push-run";

// The secret page that runs the notification check (Phase 9, 9d). The timer
// (Supabase Cron, step 9e) calls it every 5 minutes; npm run push:run calls
// it by hand for testing.
//
// Only a request carrying the secret key (CRON_SECRET) gets in:
//   Authorization: Bearer <CRON_SECRET>
// It answers with counts only, never task names or message text, except a dry
// run on the computer (never on the live site), which lists what would be sent.
//
// Optional JSON body: { "dryRun": true } to send and record nothing, and, on
// the computer only, { "at": "<ISO time>" } to pretend it's another time.

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not set, so the notification check can't run.");
    return Response.json({ error: "Not set up" }, { status: 503 });
  }
  if (!hasSecret(request.headers.get("authorization"), secret)) {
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

// Compares in constant time, so the answer's timing gives nothing away
// about how much of a guess was right.
function hasSecret(header: string | null, secret: string): boolean {
  const given = Buffer.from(header ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
