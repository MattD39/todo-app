import type { Metadata } from "next";
import { Suspense } from "react";
import { getList } from "@/lib/lists";
import { leftLabel } from "@/lib/list-rules";
import { carriedCategories, ListsScreen, ScreenLoading, Status, type SearchParams } from "@/components/screen";
import { ListPage } from "@/components/lists";

export const metadata: Metadata = { title: "List · To-Do" };

// One list's own page: its name, ← Lists, and ⋯ (Rename, Delete list).
// The items themselves (add, tick, Clear ticked, Untick all) come in step 2c.
export default function OneListPage({ params, searchParams }: PageProps<"/lists/[id]">) {
  return (
    <main className="mx-auto max-w-[640px] px-4 pb-40">
      <Suspense fallback={<ScreenLoading tab="lists" />}>
        <OneList params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function OneList({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const [{ id }, picked] = await Promise.all([params, carriedCategories(searchParams)]);
  const list = await getList(id);
  if (!list) {
    // Deleted (maybe on another device), or not yours: the database only
    // ever shows your own lists.
    return (
      <ListsScreen stats=" " picked={picked}>
        <ListPage list={null} picked={picked} />
        <Status>That list doesn&apos;t exist any more.</Status>
      </ListsScreen>
    );
  }
  const itemWord = list.total === 1 ? "item" : "items";
  return (
    <ListsScreen title={list.name} stats={`${leftLabel(list.left)} · ${list.total} ${itemWord}`} picked={picked}>
      <ListPage list={list} picked={picked} />
    </ListsScreen>
  );
}
