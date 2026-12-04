import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { checkCronSecret } from "@/lib/cron-secret";
import { pingDatabase } from "@/lib/db";

// The warm-up page (step 2d-1). A Supabase timer opens it every 4 minutes so
// the code behind the screens (Today, Calendar, Lists, Settings) and its
// database connection stay awake, and the first open after a quiet spell
// isn't slow (about 2 s asleep vs 0.2 s awake, measured Dec 4).
//
// It's a page, not an /api route, on purpose: it has to run in the same part
// of the site as the screens. The notification check's timer (/api/push/run)
// already ran every 5 minutes, yet the screens still went to sleep.
//
// Locked like /api/push/run (src/lib/cron-secret.ts): only a request carrying
//   Authorization: Bearer <CRON_SECRET>
// gets in. Anything else, a browser visit included, gets "not found". It
// reads no tasks, lists or accounts, so it has nothing private to give away,
// and answers "ok" and nothing else.
export default function WarmUpPage() {
  return (
    <Suspense>
      <WarmUp />
    </Suspense>
  );
}

async function WarmUp() {
  // Read fresh on every request (headers make the page wait for the real one).
  const access = checkCronSecret((await headers()).get("authorization"));
  if (access !== "ok") notFound();
  await pingDatabase();
  return <p>ok</p>;
}
