import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { formatDay, nowIn } from "@/lib/dates";
import { listCategories, listOpenTasks, listSavedCategoryNames } from "@/lib/tasks";
import { getTimeZone } from "@/lib/timezone";
import { getReminderSetup } from "@/lib/notification-settings";
import { buildStats, defaultCategory, pickedCategories, setCategoryParams } from "@/lib/views";
import { readShowParam, whereToShow } from "@/lib/show-task";
import { TimeZoneSync } from "@/app/timezone-sync";
import { TaskEditorProvider } from "./task-editor";
import { CategoryChips } from "./category-chips";
import { SettingsButton, SettingsButtonPlaceholder } from "./settings-menu";
import { RefreshOnReturn } from "./refresh-on-return";
import { ChatTabDot } from "./chat-tab-dot";
import { EditButton, EditModeProvider } from "./edit-mode";
import { SelectionBar } from "./selection-bar";
import { ShowTaskFromLink } from "./show-task-from-link";
import {
  CalendarPlaceholder,
  ListHeaderPlaceholder,
  ListItemsPlaceholder,
  ListsPlaceholder,
  StatsPlaceholder,
  TaskRowsPlaceholder,
} from "./loading-placeholders";

export { Status } from "./status";

// The frame shared by the Today, Upcoming, Calendar, Done and Chat screens: title + date,
// summary line, category filter chips, the add/edit editor, and the tab bar.
// The Lists screens use a lighter frame (ListsScreen, below): same header and
// tab bar, but no task editor, chips or Edit button.

// "done" is a screen but not a tab: it's opened from "See done tasks →" at the
// bottom of Today (Lists took its place in the tab bar).
export type Tab = "today" | "upcoming" | "calendar" | "done" | "lists" | "chat";

const PATHS: Record<Tab, string> = {
  today: "/",
  upcoming: "/upcoming",
  calendar: "/calendar",
  done: "/done",
  lists: "/lists",
  chat: "/chat",
};

const TABS: { tab: Tab; label: string; path: string; icon: React.ReactNode }[] = [
  {
    tab: "today",
    label: "Today",
    path: "/",
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    ),
  },
  { tab: "upcoming", label: "Upcoming", path: "/upcoming", icon: <path d="M4 6h16M4 12h10M4 18h6" /> },
  {
    tab: "lists",
    label: "Lists",
    path: "/lists",
    // A checklist: two ticked lines and one open one.
    icon: <path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M4 17.5h2M10 6h11M10 12h11M10 18h11" />,
  },
  {
    tab: "calendar",
    label: "Calendar",
    path: "/calendar",
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </>
    ),
  },
  {
    tab: "chat",
    label: "Chat",
    path: "/chat",
    icon: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  },
];

const TITLES: Record<Tab, string> = {
  today: "Today",
  upcoming: "Upcoming",
  calendar: "Calendar",
  done: "Done",
  lists: "Lists",
  chat: "Chat",
};

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Loads what every screen needs. The category chips that are on come from the
// address bar (?cat=Work&cat=Fitness) so they survive a refresh and carry
// across tabs. None on = "All".
export async function loadScreen(searchParams: SearchParams) {
  const [user, timeZone, params] = await Promise.all([getCurrentUser(), getTimeZone(), searchParams]);
  const [open, categoryRows, savedCategories, reminderSetup] = await Promise.all([
    listOpenTasks(),
    listCategories(),
    listSavedCategoryNames(),
    getReminderSetup(),
  ]);
  const categories = categoryRows.map((c) => c.name);
  // Unknown names (e.g. a category whose last task was deleted) are left out.
  const picked = pickedCategories(params.cat, categories);
  // categories: the chips; savedCategories: the task sheet's Category list.
  // show: a task to highlight, from a tapped reminder (?show=<id>).
  const show = readShowParam(params.show);
  // reminders: for the task editor's "Reminder at 5:30 PM" hint.
  const reminders = { ...reminderSetup, timeZone };
  return { user, timeZone, now: nowIn(timeZone), open, categories, savedCategories, picked, show, reminders };
}

export type ScreenData = Awaited<ReturnType<typeof loadScreen>>;

// The screens where you can select several tasks with Edit (the ones with
// swipe to delete).
const EDIT_TABS: Tab[] = ["today", "upcoming", "done"];

export function Screen({ tab, data, children }: { tab: Tab; data: ScreenData; children: React.ReactNode }) {
  const screen = <ScreenFrame tab={tab} data={data}>{children}</ScreenFrame>;
  return EDIT_TABS.includes(tab) ? <EditModeProvider>{screen}</EditModeProvider> : screen;
}

function ScreenFrame({ tab, data, children }: { tab: Tab; data: ScreenData; children: React.ReactNode }) {
  const stats = buildStats(data.open, data.now);
  const chips = <CategoryChips categories={data.categories} picked={data.picked} />;
  return (
    <TaskEditorProvider
      savedCategories={data.savedCategories}
      defaultCategory={defaultCategory(data.picked)}
      today={data.now.today}
      reminders={data.reminders}
      screen={tab === "chat" || tab === "lists" ? null : tab}
      picked={data.picked}
      showAddButton={tab !== "chat"} // it would sit on top of the chat's Send button
      enterToAdd={tab === "today" || tab === "upcoming" || tab === "calendar"}
    >
      <TimeZoneSync serverTimeZone={data.timeZone} savedTimeZone={data.user.timeZone} />
      <RefreshOnReturn />
      <ScreenHeader
        tab={tab}
        email={data.user.email ?? ""}
        dateLine={formatDay(data.now.today)}
        stats={
          <>
            <b className="text-ink">{stats.dueToday}</b> due today ·{" "}
            {stats.overdue ? (
              <span className="text-high">
                <b>{stats.overdue}</b> overdue
              </span>
            ) : (
              "nothing overdue"
            )}{" "}
            · {stats.open} open
          </>
        }
      >
        {/* The chat always looks at every task, so the category filter doesn't apply there. */}
        {EDIT_TABS.includes(tab) ? (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">{chips}</div>
            <EditButton />
          </div>
        ) : (
          tab !== "chat" && chips
        )}
      </ScreenHeader>

      {children}

      {/* Opened from a reminder: highlight the task (or go to its screen). */}
      {data.show && (tab === "today" || tab === "upcoming") && (
        <ShowTaskFromLink
          taskId={data.show}
          decision={whereToShow(tab, data.open.find((t) => t.id === data.show), data.now.today)}
        />
      )}

      <TabBar current={tab} picked={data.picked} />
      {/* Covers the tab bar while selecting tasks (edit mode only). */}
      <SelectionBar />
    </TaskEditorProvider>
  );
}

// The Lists screens' frame: the same header (title, date, Settings) and tab
// bar as the task screens, without the task editor, chips or Edit button.
// The toast (for "Deleted Groceries · Undo") comes from src/app/lists/layout.tsx.
// `picked`: the category chips that were on, only carried along so they're
// still on when you go back to a task screen.
// `header`: extra things pinned in the header (a list's Add box), so they
// stay in view while the items scroll underneath.
export async function ListsScreen({
  title,
  stats,
  picked,
  header,
  children,
}: {
  title?: string;
  stats: React.ReactNode;
  picked: string[];
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Who's signed in first: the clock can only be read after that (Next.js rule).
  const user = await getCurrentUser();
  const timeZone = await getTimeZone();
  return (
    <>
      <RefreshOnReturn />
      <ScreenHeader
        tab="lists"
        title={title}
        email={user.email ?? ""}
        dateLine={formatDay(nowIn(timeZone).today)}
        stats={stats}
      >
        {header}
      </ScreenHeader>
      {children}
      <TabBar current="lists" picked={picked} />
    </>
  );
}

// The category chips carried in the address (?cat=Work), as plain names. Only
// used to carry them along; the task screens check them properly.
export async function carriedCategories(searchParams: SearchParams): Promise<string[]> {
  const cat = (await searchParams).cat;
  return (Array.isArray(cat) ? cat : cat ? [cat] : []).slice(0, 20);
}

// Shown on its own while a screen loads, so the title and tab bar don't jump,
// with grey placeholder rows in the shape of the screen that's coming (step
// 2d-2, loading-placeholders.tsx). The rows and the counts-line bar fade in
// only if loading takes longer than about 0.3 s. Chat keeps its plain
// loading (its own screen shows straight away).
// `list`: a list's own page. Its title stays blank instead of saying "Lists",
// since the list's name isn't known yet.
export function ScreenLoading({ tab, list = false }: { tab: Tab; list?: boolean }) {
  const isChat = tab === "chat";
  return (
    <>
      <ScreenHeader tab={tab} title={list ? " " : undefined} stats={isChat ? undefined : <StatsPlaceholder />}>
        {list && <ListHeaderPlaceholder />}
        {/* Room for the line with the Edit button (and chips), so the rows
            don't jump down when it arrives. */}
        {EDIT_TABS.includes(tab) && <div aria-hidden className="h-[1.9rem]" />}
      </ScreenHeader>
      {tab === "lists" ? (
        list ? <ListItemsPlaceholder /> : <ListsPlaceholder />
      ) : tab === "calendar" ? (
        <CalendarPlaceholder />
      ) : (
        !isChat && <TaskRowsPlaceholder />
      )}
      <TabBar current={tab} picked={[]} />
    </>
  );
}

function ScreenHeader({
  tab,
  title,
  email,
  dateLine,
  stats,
  children,
}: {
  tab: Tab;
  title?: string; // instead of the tab's name (a list's own page shows the list's name)
  email?: string; // missing while the screen loads
  dateLine?: string;
  stats?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-[env(safe-area-inset-top,0px)] z-[5] flex flex-col gap-2.5 bg-bg pt-3.5 pb-2.5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-[1.75rem] leading-[1.1] font-bold tracking-[-0.01em] break-words min-w-0">{title ?? TITLES[tab]}</h1>
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[0.78rem] font-medium tracking-[0.06em] whitespace-nowrap text-muted uppercase">
            {dateLine}
          </span>
          {email === undefined ? <SettingsButtonPlaceholder /> : <SettingsButton email={email} />}
        </div>
      </div>
      <div className="text-[0.92rem] text-muted">{stats ?? " "}</div>
      {children}
    </header>
  );
}

// A screen's address, keeping the category chips that are on (so they carry
// across screens). `path` overrides the screen's own (a list's page).
export function hrefFor(tab: Tab, picked: string[], path = PATHS[tab]) {
  const query = setCategoryParams(new URLSearchParams(), picked).toString();
  return query ? `${path}?${query}` : path;
}

// On a computer it stays within the content column (640 px), like the
// screens above it (step 3a); a phone is narrower, so it fills the width.
// While a pop-up is open it's hidden (globals.css, data-tab-bar).
function TabBar({ current, picked }: { current: Tab; picked: string[] }) {
  // Done is opened from Today, so Today stays lit while you're there.
  const lit = current === "done" ? "today" : current;
  return (
    <nav
      aria-label="Screens"
      data-tab-bar=""
      className="fixed inset-x-0 bottom-0 z-[6] mx-auto max-w-[40rem] min-[641px]:rounded-t-[14px] min-[641px]:border-x grid grid-cols-5 border-t border-line bg-surface pr-[max(0.5rem,env(safe-area-inset-right,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[max(0.5rem,env(safe-area-inset-left,0px))]"
    >
      {TABS.map(({ tab, label, icon }) => (
        <Link
          key={tab}
          href={hrefFor(tab, picked)}
          aria-current={tab === lit ? "page" : undefined}
          className={`flex h-16 flex-col items-center justify-center gap-[0.1875rem] text-[0.74rem] ${
            tab === lit ? "font-bold text-accent" : "text-muted"
          }`}
        >
          <span className="relative">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="size-[1.375rem]"
            >
              {icon}
            </svg>
            {tab === "chat" && <ChatTabDot />}
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}
