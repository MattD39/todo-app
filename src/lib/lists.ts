import "server-only";
import { z } from "zod";
import { getCurrentUser } from "./auth";
import { runAsUser, type Db } from "./db";
import { Prisma } from "@/generated/prisma/client";
import {
  checkListName,
  cleanListName,
  findSimilarList,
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

// Everything needed to put a deleted list back exactly as it was (Undo).
// Kept by the browser for the few seconds the Undo bar shows; checked again
// in full when it comes back, since anyone could send anything.
export type DeletedList = {
  id: string;
  name: string;
  createdAt: string;
  items: { id: string; text: string; addedAt: string; tickedAt: string | null }[];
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

// One list (null if it doesn't exist or isn't yours).
export async function getList(id: string): Promise<ListSummary | null> {
  if (!isUuid(id)) return null;
  return asCurrentUser(async (tx) => {
    const row = await tx.list.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        _count: { select: { items: true } },
        items: { where: { tickedAt: null }, select: { id: true } },
      },
    });
    return row && { id: row.id, name: row.name, left: row.items.length, total: row._count.items };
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
        items: { select: { id: true, text: true, addedAt: true, tickedAt: true } },
      },
    });
    if (!row) throw new ListError(GONE);
    await tx.list.delete({ where: { id } }); // its items go with it
    return {
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
      items: row.items.map((item) => ({
        id: item.id,
        text: item.text,
        addedAt: item.addedAt.toISOString(),
        tickedAt: item.tickedAt?.toISOString() ?? null,
      })),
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
        })),
      });
    }
    return { id: list.id, name };
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const GONE = "That list doesn't exist any more.";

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
