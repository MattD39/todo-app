import type { Metadata } from "next";
import { Suspense } from "react";
import { getList } from "@/lib/lists";
import { leftLabel } from "@/lib/list-rules";
import { carriedCategories, ListsScreen, ScreenLoading, Status, type SearchParams } from "@/components/screen";
import { ItemList, ListPage } from "@/components/lists";

export const metadata: Metadata = { title: "List · Donely" };

// One list's own page. Pinned at the top: its name, ← Lists, ⋯ (Rename,
// Delete list) and the Add box. Below: its items (not ticked, then ticked).
export default function OneListPage({ params, searchParams }: PageProps<"/lists/[id]">) {
  return (
    <main className="mx-auto max-w-[40rem] px-4">
      {/* No bottom padding: the Lists box adds its own measured space (lists-frame.tsx). */}
      <Suspense fallback={<ScreenLoading tab="lists" list />}>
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
      <ListsScreen stats=" " picked={picked} header={<ListPage list={null} picked={picked} />}>
        <Status>That list doesn&apos;t exist any more.</Status>
      </ListsScreen>
    );
  }
  const itemWord = list.total === 1 ? "item" : "items";
  return (
    <ListsScreen
      title={list.name}
      stats={`${leftLabel(list.left)} · ${list.total} ${itemWord}`}
      picked={picked}
      header={<ListPage list={list} picked={picked} />}
    >
      <ItemList listId={list.id} items={list.items} />
    </ListsScreen>
  );
}
