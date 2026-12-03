import "server-only";
import { z } from "zod";
import { getCurrentUser } from "./auth";
import { runAsUser, type Db } from "./db";
import { Prisma } from "@/generated/prisma/client";
import {
  checkItemText,
  checkListName,
  cleanItemText,
  cleanListName,
  findSimilarList,
  moveAfter,
  planAdd,
  positionAt,
  sortItems,
  MAX_ITEM_TEXT,
  MAX_ITEMS_PER_LIST,
  MAX_LIST_NAME,
  MAX_LISTS,
  sortLists,
} from "./list-rules";

// Reading and changing Lists (Feature 2). Everything runs as the signed-in
// person through runAsUser, so the database's own rules (row level security,
// added in 2a) only ever let it reach that person's lists — even if a query
// here forgot to say whose.

// A problem to show the person as it is ("You already have a list called…").
// `existing`: the list a name clashed with, so the screen can offer to open it.
export class ListError extends Error {
  constructor(
    message: string,
    readonly existing?: { id: string; name: string },
  ) {
    super(message);
  }
}

export type ListSummary = { id: string; name: string; left: number; total: number };

// One thing on a list. Times are ISO strings (they travel to the browser).
// tickedAt: null = not ticked yet. position: its place in the list
// (positionAt in list-rules.ts; smaller = higher up).
export type ItemDTO = { id: string; text: string; addedAt: string; tickedAt: string | null; position: number };

// A list with its items, in THE order (sortItems in list-rules.ts).
export type ListDetail = ListSummary & { items: ItemDTO[] };

// What adding an item did (see planAdd in list-rules.ts).
// wasTickedAt: for "unticked", when it had been ticked (so Chat's Undo can
// tick it again exactly as it was).
export type AddResult = {
  kind: "added" | "unticked" | "already";
  item: { id: string; text: string };
  wasTickedAt?: string;
};

// Everything needed to put a deleted list back exactly as it was (Undo).
// Kept by the browser for the few seconds the Undo bar shows; checked again
// in full when it comes back, since anyone could send anything.
export type DeletedList = {
  id: string;
  name: string;
  createdAt: string;
  items: ItemDTO[];
};

// ─── Reading ─────────────────────────────────────────────────────────────────

// Your lists, A to Z, with how many items are left (not ticked) on each.
export async function listLists(): Promise<ListSummary[]> {
  return asCurrentUser(async (tx) => {
    const rows = await tx.list.findMany({
      select: {
        id: true,
        name: true,
        _count: { select: { items: true } },
        items: { where: { tickedAt: null }, select: { id: true } },
      },
    });
    return sortLists(rows.map((r) => ({ id: r.id, name: r.name, left: r.items.length, total: r._count.items })));
  });
}

// Every list with its items, A to Z, items in THE order (sortItems). For
// the Chat tab's snapshot, so Claude can see what's on your lists.
export async function listListsWithItems(): Promise<ListDetail[]> {
  return asCurrentUser(async (tx) => {
    const rows = await tx.list.findMany({ select: { id: true, name: true, items: { select: itemSelect } } });
    return sortLists(
      rows.map((row) => {
        const items = sortItems(row.items.map(toItemDTO));
        return { id: row.id, name: row.name, left: items.filter((i) => !i.tickedAt).length, total: items.length, items };
      }),
    );
  });
}

// One list with its items (null if it doesn't exist or isn't yours).
export async function getList(id: string): Promise<ListDetail | null> {
  if (!isUuid(id)) return null;
  return asCurrentUser(async (tx) => {
    const row = await tx.list.findUnique({
      where: { id },
      select: { id: true, name: true, items: { select: itemSelect } },
    });
    if (!row) return null;
    const items = sortItems(row.items.map(toItemDTO));
    return {
      id: row.id,
      name: row.name,
      left: items.filter((item) => !item.tickedAt).length,
      total: items.length,
      items,
    };
  });
}

// ─── Changing ────────────────────────────────────────────────────────────────

// Makes a new list. Refuses a name that's the same as an existing list's
// (ignoring capitals, spaces and simple plurals).
export async function createList(rawName: string): Promise<{ id: string; name: string }> {
  const name = cleanListName(rawName);
  const problem = checkListName(name);
  if (problem) throw new ListError(problem);
  return asCurrentUser(async (tx, userId) => {
    const existing = await tx.list.findMany({ select: { id: true, name: true } });
    refuseSimilar(name, existing);
    if (existing.length >= MAX_LISTS) throw new ListError(`You can have up to ${MAX_LISTS} lists. Delete one first.`);
    return saveName(() => tx.list.create({ data: { userId, name }, select: { id: true, name: true } }), name);
  });
}

// Renames a list. Changing only the capitals of its own name is fine.
export async function renameList(id: string, rawName: string): Promise<{ id: string; name: string }> {
  const name = cleanListName(rawName);
  const problem = checkListName(name);
  if (problem) throw new ListError(problem);
  if (!isUuid(id)) throw new ListError(GONE);
  return asCurrentUser(async (tx) => {
    const existing = await tx.list.findMany({ select: { id: true, name: true } });
    if (!existing.some((list) => list.id === id)) throw new ListError(GONE);
    refuseSimilar(name, existing, id);
    return saveName(() => tx.list.update({ where: { id }, data: { name }, select: { id: true, name: true } }), name);
  });
}

// Adds an item to a list, following the "already on the list" rule: if it's
// there and ticked, it's unticked (and counts as just added, so it goes to
// the bottom, even if it had been dragged somewhere else); if it's there and
// not ticked, nothing changes. Matching ignores capitals, spaces and simple
// plurals. A new item lands at the bottom: the database gives it its place.
export async function addItem(listId: string, rawText: string): Promise<AddResult> {
  const text = cleanItemText(rawText);
  const problem = checkItemText(text);
  if (problem) throw new ListError(problem);
  if (!isUuid(listId)) throw new ListError(GONE);
  return asCurrentUser(async (tx) => {
    const list = await tx.list.findUnique({ where: { id: listId }, select: { items: { select: itemSelect } } });
    if (!list) throw new ListError(GONE);
    const plan = planAdd(text, list.items.map(toItemDTO));
    if (plan.kind === "already") return { kind: "already", item: { id: plan.item.id, text: plan.item.text } };
    if (plan.kind === "untick") {
      // To the bottom: "now" from the database's clock, the same clock that
      // places new items, so items added at the same moment can't swap
      // places because two clocks differ slightly.
      await tx.$executeRaw`
        UPDATE "ListItem"
        SET "tickedAt" = NULL, "addedAt" = clock_timestamp(),
            "position" = extract(epoch from clock_timestamp()) * 1000000
        WHERE "id" = ${plan.item.id}::uuid`;
      return {
        kind: "unticked",
        item: { id: plan.item.id, text: plan.item.text },
        wasTickedAt: plan.item.tickedAt ?? undefined,
      };
    }
    if (list.items.length >= MAX_ITEMS_PER_LIST) {
      throw new ListError(`A list can have up to ${MAX_ITEMS_PER_LIST} items. Clear some ticked ones first.`);
    }
    const made = await tx.listItem.create({ data: { listId, text }, select: { id: true, text: true } });
    return { kind: "added", item: made };
  });
}

// Ticks or unticks one item. Unticking puts it back in its old place (its
// place doesn't change while it's ticked); adding it again instead puts it
// at the bottom.
export async function setItemTicked(itemId: string, ticked: boolean): Promise<void> {
  if (!isUuid(itemId)) throw new ListError(ITEM_GONE);
  await asCurrentUser(async (tx) => {
    // updateMany: no error when there's no such item; the count says so.
    const { count } = await tx.listItem.updateMany({
      where: { id: itemId },
      data: { tickedAt: ticked ? new Date() : null },
    });
    if (count === 0) throw new ListError(ITEM_GONE);
  });
}

// Saves a drag (step 3b): moves a not-ticked item to just below another
// not-ticked item (afterId), or to the top (null), and renumbers the list's
// places (moveAfter in list-rules.ts). Refused, so the screen puts the item
// back, if the list changed in a way that makes the move meaningless (the
// item was ticked or deleted meanwhile, e.g. from Chat).
export async function moveItem(listId: string, itemId: string, afterId: string | null): Promise<void> {
  if (!isUuid(listId) || !isUuid(itemId) || (afterId !== null && !isUuid(afterId))) throw new ListError(MOVED_MEANWHILE);
  await asCurrentUser(async (tx) => {
    const list = await tx.list.findUnique({ where: { id: listId }, select: { items: { select: itemSelect } } });
    if (!list) throw new ListError(GONE);
    const moved = moveAfter(list.items.map(toItemDTO), itemId, afterId);
    if (!moved) throw new ListError(MOVED_MEANWHILE);
    // Only the items whose place changed, in one statement.
    const before = new Map(list.items.map((item) => [item.id, item.position]));
    const changed = moved.filter((item) => before.get(item.id) !== item.position);
    if (changed.length === 0) return;
    await tx.$executeRaw`
      UPDATE "ListItem" AS li SET "position" = v.position
      FROM unnest(${changed.map((i) => i.id)}::uuid[], ${changed.map((i) => i.position)}::float8[]) AS v(id, position)
      WHERE li."id" = v.id AND li."listId" = ${listId}::uuid`;
  });
}

// Deletes one item. Returns a copy of it for Undo.
export async function deleteItem(itemId: string): Promise<{ listId: string; item: ItemDTO }> {
  if (!isUuid(itemId)) throw new ListError(ITEM_GONE);
  return asCurrentUser(async (tx) => {
    const row = await tx.listItem.findUnique({ where: { id: itemId }, select: { ...itemSelect, listId: true } });
    if (!row) throw new ListError(ITEM_GONE);
    await tx.listItem.delete({ where: { id: itemId } });
    return { listId: row.listId, item: toItemDTO(row) };
  });
}

// "Clear ticked": deletes every ticked item on a list. Returns copies for Undo.
export async function clearTicked(listId: string): Promise<ItemDTO[]> {
  if (!isUuid(listId)) throw new ListError(GONE);
  return asCurrentUser(async (tx) => {
    const rows = await tx.listItem.findMany({ where: { listId, tickedAt: { not: null } }, select: itemSelect });
    if (rows.length) await tx.listItem.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    return rows.map(toItemDTO);
  });
}

// "Untick all": unticks every ticked item on a list (each goes back to its
// old place). Returns what each was, for Undo.
export async function untickAll(listId: string): Promise<{ id: string; tickedAt: string }[]> {
  if (!isUuid(listId)) throw new ListError(GONE);
  return asCurrentUser(async (tx) => {
    const rows = await tx.listItem.findMany({
      where: { listId, tickedAt: { not: null } },
      select: { id: true, tickedAt: true },
    });
    if (rows.length) await tx.listItem.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { tickedAt: null } });
    return rows.map((r) => ({ id: r.id, tickedAt: r.tickedAt!.toISOString() }));
  });
}

// Undo for deleting an item or Clear ticked: puts the items back on their
// list exactly as they were (same ids, times, ticks and places). Checked in full,
// since the copies came back from the browser. Items already back (Undo
// tapped twice) are skipped.
export async function restoreItems(listId: string, copies: unknown): Promise<void> {
  const parsed = itemsShape.safeParse(copies);
  if (!isUuid(listId) || !parsed.success) throw new ListError("Couldn't bring that back.");
  const items = parsed.data;
  await asCurrentUser(async (tx) => {
    const list = await tx.list.findUnique({ where: { id: listId }, select: { _count: { select: { items: true } } } });
    if (!list) throw new ListError(GONE);
    if (list._count.items + items.length > MAX_ITEMS_PER_LIST) {
      throw new ListError(`Couldn't bring them back: a list can have up to ${MAX_ITEMS_PER_LIST} items.`);
    }
    await tx.listItem.createMany({
      data: items.map((item) => ({
        id: item.id,
        listId,
        text: item.text,
        addedAt: new Date(item.addedAt),
        tickedAt: item.tickedAt ? new Date(item.tickedAt) : null,
        position: item.position ?? positionAt(item.addedAt),
      })),
      skipDuplicates: true,
    });
  });
}

// Undo for Untick all: ticks those items again, with their old tick times.
// Ones ticked again or deleted since are left as they are.
export async function retickItems(listId: string, ticks: unknown): Promise<void> {
  const parsed = ticksShape.safeParse(ticks);
  if (!isUuid(listId) || !parsed.success) throw new ListError("Couldn't undo that.");
  await asCurrentUser(async (tx) => {
    for (const { id, tickedAt } of parsed.data) {
      await tx.listItem.updateMany({ where: { id, listId, tickedAt: null }, data: { tickedAt: new Date(tickedAt) } });
    }
  });
}

// Chat's Undo for a list it made: removes it, but only while it's still
// empty, so nothing added since is lost by surprise. (Undo all undoes the
// items added in the same message first, so the list is empty by then.)
export async function deleteListIfEmpty(listId: string): Promise<void> {
  if (!isUuid(listId)) throw new ListError(GONE);
  await asCurrentUser(async (tx) => {
    const list = await tx.list.findUnique({
      where: { id: listId },
      select: { name: true, _count: { select: { items: true } } },
    });
    if (!list) throw new ListError(GONE);
    if (list._count.items > 0) throw new ListError(`${list.name} has items on it now, so it wasn't removed.`);
    await tx.list.delete({ where: { id: listId } });
  });
}

// Deletes a list and its items. Returns a copy of both for Undo.
export async function deleteList(id: string): Promise<DeletedList> {
  if (!isUuid(id)) throw new ListError(GONE);
  return asCurrentUser(async (tx) => {
    const row = await tx.list.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        createdAt: true,
        items: { select: itemSelect },
      },
    });
    if (!row) throw new ListError(GONE);
    await tx.list.delete({ where: { id } }); // its items go with it
    return {
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
      items: row.items.map(toItemDTO),
    };
  });
}

// Undo: puts a deleted list back with the same id, name and items. Checked
// like a new list (the copy came back from the browser), and refused if a
// list with a similar name was made in the meantime.
export async function restoreList(copy: unknown): Promise<{ id: string; name: string }> {
  const parsed = deletedListShape.safeParse(copy);
  if (!parsed.success) throw new ListError("Couldn't bring that list back.");
  const list = parsed.data;
  const name = cleanListName(list.name);
  return asCurrentUser(async (tx, userId) => {
    const existing = await tx.list.findMany({ select: { id: true, name: true } });
    if (existing.some((l) => l.id === list.id)) return { id: list.id, name }; // already back (Undo tapped twice)
    const similar = findSimilarList(name, existing);
    if (similar) throw new ListError(`Couldn't bring it back: you now have a list called ${similar.name}.`, similar);
    if (existing.length >= MAX_LISTS) throw new ListError(`You can have up to ${MAX_LISTS} lists. Delete one first.`);
    await tx.list.create({ data: { id: list.id, userId, name, createdAt: new Date(list.createdAt) } });
    if (list.items.length) {
      await tx.listItem.createMany({
        data: list.items.map((item) => ({
          id: item.id,
          listId: list.id,
          text: item.text,
          addedAt: new Date(item.addedAt),
          tickedAt: item.tickedAt ? new Date(item.tickedAt) : null,
          position: item.position ?? positionAt(item.addedAt),
        })),
      });
    }
    return { id: list.id, name };
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const GONE = "That list doesn't exist any more.";
const ITEM_GONE = "That item isn't on the list any more.";
const MOVED_MEANWHILE = "Couldn't move that: the list changed. Try again.";

const itemSelect = { id: true, text: true, addedAt: true, tickedAt: true, position: true } as const;

function toItemDTO(row: { id: string; text: string; addedAt: Date; tickedAt: Date | null; position: number }): ItemDTO {
  return {
    id: row.id,
    text: row.text,
    addedAt: row.addedAt.toISOString(),
    tickedAt: row.tickedAt?.toISOString() ?? null,
    position: row.position,
  };
}

// An item's place, as it comes back from the browser for Undo. Optional, so a
// copy made just before this change still comes back (placed by its added
// time, as before).
const positionShape = z.number().finite().optional();

const itemShape = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(MAX_ITEM_TEXT),
  addedAt: z.iso.datetime(),
  tickedAt: z.iso.datetime().nullable(),
  position: positionShape,
});
const itemsShape = z.array(itemShape).min(1).max(MAX_ITEMS_PER_LIST);
const ticksShape = z
  .array(z.object({ id: z.uuid(), tickedAt: z.iso.datetime() }))
  .min(1)
  .max(MAX_ITEMS_PER_LIST);

const deletedListShape = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(MAX_LIST_NAME),
  createdAt: z.iso.datetime(),
  items: z
    .array(
      z.object({
        id: z.uuid(),
        text: z.string().trim().min(1).max(MAX_ITEM_TEXT),
        addedAt: z.iso.datetime(),
        tickedAt: z.iso.datetime().nullable(),
        position: positionShape,
      }),
    )
    .max(MAX_ITEMS_PER_LIST),
});

function isUuid(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

function refuseSimilar(name: string, existing: { id: string; name: string }[], exceptId?: string) {
  const similar = findSimilarList(name, existing, exceptId);
  if (similar) throw new ListError(`You already have a list called ${similar.name}.`, similar);
}

// Saves a name; if the database still finds the exact name taken (two taps
// at once), says so instead of failing.
async function saveName<T>(save: () => Promise<T>, name: string): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ListError(`You already have a list called ${name}.`);
    }
    throw error;
  }
}

async function asCurrentUser<T>(work: (tx: Db, userId: string) => Promise<T>): Promise<T> {
  const user = await getCurrentUser();
  return runAsUser(user.id, (tx) => work(tx, user.id));
}
