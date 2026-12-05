import type { Metadata } from "next";
import { Suspense } from "react";
import { listLists } from "@/lib/lists";
import { listsSummary } from "@/lib/list-rules";
import { carriedCategories, ListsScreen, ScreenLoading, type SearchParams } from "@/components/screen";
import { ListsOverview } from "@/components/lists";

export const metadata: Metadata = { title: "Lists · Donely" };

// The Lists screen: your lists A to Z, each with how many items are left,
// and a New list button. Lists are things that aren't tasks (Groceries,
// Packing): no dates, so they never show on Today, Upcoming or Calendar.
export default function ListsPage({ searchParams }: PageProps<"/lists">) {
  return (
    <main className="mx-auto max-w-[40rem] px-4">
      {/* No bottom padding: the Lists box adds its own measured space (lists-frame.tsx). */}
      <Suspense fallback={<ScreenLoading tab="lists" />}>
        <Lists searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Lists({ searchParams }: { searchParams: SearchParams }) {
  const [lists, picked] = await Promise.all([listLists(), carriedCategories(searchParams)]);
  return (
    <ListsScreen stats={listsSummary(lists)} picked={picked}>
      <ListsOverview lists={lists} picked={picked} />
    </ListsScreen>
  );
}
