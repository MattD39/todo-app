import Link from "next/link";
import { Suspense } from "react";
import { listDoneTasks } from "@/lib/tasks";
import { inCategories } from "@/lib/views";
import { TaskGroup } from "@/components/task-list";
import { hrefFor, loadScreen, Screen, ScreenLoading, Status, type SearchParams } from "@/components/screen";

// The Done screen: finished tasks and each tick of a repeating task ("brush
// teeth" ticked today shows here as its own entry), most recent first.
// Opened from "See done tasks →" at the bottom of Today (it used to be a tab);
// everything else about it is unchanged.
export default function DonePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto max-w-[640px] px-4 pb-40">
      <Suspense fallback={<ScreenLoading tab="done" />}>
        <Done searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const SHOW_LAST = 100;

async function Done({ searchParams }: { searchParams: SearchParams }) {
  const [data, done] = await Promise.all([loadScreen(searchParams), listDoneTasks(SHOW_LAST)]);
  const tasks = inCategories(done, data.picked);

  return (
    <Screen tab="done" data={data}>
      <Link
        href={hrefFor("today", data.picked)}
        className="-ml-2 inline-block rounded-lg px-2 py-2 font-bold text-accent underline-offset-2 hover:underline"
      >
        ← Today
      </Link>
      {tasks.length === 0 ? (
        <Status>Finished tasks show up here.</Status>
      ) : (
        <TaskGroup
          title={done.length === SHOW_LAST ? `Last ${SHOW_LAST} completed` : "Completed"}
          tasks={tasks}
          now={data.now}
          timeZone={data.timeZone}
          swipe
          // A repeating task's older entries show ticked but can't be un-ticked:
          // only its most recent tick can be undone (same as the Calendar).
          isLocked={(t) => "isLatest" in t && !t.isLatest}
        />
      )}
    </Screen>
  );
}
