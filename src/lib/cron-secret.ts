import "server-only";
import { timingSafeEqual } from "node:crypto";

// The secret-key check shared by the pages only the Supabase timers may open:
// the notification check (/api/push/run) and the warm-up (/warm-up, 2d-1).
// A request gets in only if it carries
//   Authorization: Bearer <CRON_SECRET>
// "not-set" means CRON_SECRET is missing on this server, so nobody gets in.
export function checkCronSecret(authorization: string | null): "ok" | "not-set" | "refused" {
  const secret = process.env.CRON_SECRET;
  if (!secret) return "not-set";
  // Compared in constant time, so the answer's timing gives nothing away
  // about how much of a guess was right.
  const given = Buffer.from(authorization ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected) ? "ok" : "refused";
}
