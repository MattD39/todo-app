<img src="docs/images/donely-logo.png" width="72" alt="The Donely logo: a white chat bubble on a green rounded square, with a mini list inside: one ticked row and two still to do">

# Donely: a task app that Claude can use

_From to-do to done._

Donely is a personal to-do app (web + iPhone home-screen app) with Claude built in, and an **MCP server** so people can manage their tasks from inside Claude itself: claude.ai, the Claude iPhone app, Claude Desktop or Claude Code.

**Live:** https://mattd-tasks.vercel.app (sign-ups are currently closed)

<table>
  <tr>
    <td><img src="docs/screenshots/today.png" width="160" alt="Today screen: an overdue task, three due today with times and repeats, and tasks with no date, each with its priority and category"></td>
    <td><img src="docs/screenshots/lists.png" width="160" alt="A Groceries list: five items to get with an Add box above, and a Ticked section at the bottom with bread greyed out and crossed off, plus Untick all and Clear ticked"></td>
    <td><img src="docs/screenshots/task.png" width="160" alt="Editing a task: six steps suggested by Claude, one ticked off, with Suggest steps and Ask Claude below"></td>
    <td><img src="docs/screenshots/chat.png" width="160" alt="Chat tab: asked to add a task and tick one off, Claude does both and shows each change with an Undo button"></td>
    <td><img src="docs/screenshots/calendar.png" width="160" alt="Calendar: December with dots on days that have tasks, and the picked day's task listed below"></td>
  </tr>
  <tr>
    <td align="center"><b>Today</b><br>overdue first, then by priority</td>
    <td align="center"><b>Lists</b><br>ticked items greyed at the bottom</td>
    <td align="center"><b>Claude suggests steps</b></td>
    <td align="center"><b>Chat changes tasks</b><br>each with Undo</td>
    <td align="center"><b>Calendar</b><br>faint dots = later repeats</td>
  </tr>
</table>

<p>
  <img src="docs/screenshots/claude-mcp.png" width="600" alt="claude.ai answering 'What's due on my To-Do list this week?' after calling the To-Do connector (Listed To-Do open tasks): two overdue tasks, one due today, five coming up by day, and three with no due date"><br>
  <em>My own Claude (claude.ai) answering "What's due on my To-Do list this week?" through the app's MCP server. (Taken before the app was renamed Donely.)</em>
</p>

> **How it was built:** I designed and directed this project with **Claude Code** (Anthropic's AI coding agent). I set the goals, made the product and security decisions, reviewed each step and tested every feature by hand. Claude Code wrote the code to my plans, one small step at a time.
>
> I'm not a software developer by background. This project is how I learned to build with AI agents: planning features, testing every step, and catching the bugs the AI missed, like a Stop button that secretly re-sent messages, and time zone errors in the MCP server.

---

## At a glance

|                  |                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **What it does** | Tasks with due dates and times, priorities, categories, steps and repeats; Today, Upcoming, Lists and Calendar views; shopping-style lists you tick off and untick, in your own order (press and hold to drag on iPhone); notifications; installs on iPhone as a home-screen app |
| **AI features**  | Claude suggests steps for a task, answers questions about a task, and chats about your tasks and lists: adding, changing and ticking off when you clearly ask (with Undo), and asking when something could be a list item or a task |
| **MCP server**   | Connect your own Claude (or Grok) to your tasks and lists: 12 tools (read, add, change, tick off, save a category, make a list; no delete), standard OAuth sign-in, per-user database isolation |
| **Safety**       | Every user's data is isolated by the database itself (Postgres row-level security); per-user limits on Claude use and on changes; prompt-injection defences; automated checks for all of it |
| **Stack**        | Next.js 16 (React 19, TypeScript), Tailwind CSS 4, Supabase (Postgres + Auth), Prisma 7, Claude API (Claude Haiku 5.5), MCP (`mcp-handler`), dnd-kit (drag and drop), Vercel |

---

## The MCP server: use your to-do list from inside Claude

[MCP (Model Context Protocol)](https://modelcontextprotocol.io) is the open standard for giving AI assistants new tools. This app runs an MCP server at `/api/mcp`, so anyone with an account can say to their own Claude things like _"What's due this week?"_, _"Add 'book dentist' for Friday at 9"_ or _"Add eggs to my groceries"_ and Claude does it in their app.

### Connecting it (claude.ai)

1. Go to **Settings → Plugins → Connectors**, then **Browse plugins → Add custom connector**, give it a name (for example Donely) and enter the URL `https://mattd-tasks.vercel.app/api/mcp`. (Menu names can vary by Claude plan.)
2. Claude sends you to the app's own **"Allow Claude to use your Donely list?"** page. Sign in, check what it may do, press **Allow**.
3. In any chat, switch on the connector. It also works in the Claude iPhone app.

### Connecting it (Grok)

Add a custom connector in Grok with the same URL, `https://mattd-tasks.vercel.app/api/mcp`. No headers are needed: Grok signs in through the same sign-in and **"Allow?"** pages as Claude.

> **Note for Grok users:** after new tools are added to the app, Grok may keep its old tool list. Remove the connector in Grok, add it again with the same URL, then start a new chat. Claude picks up new tools by itself.

### The tools

| Tool              | What it does                                                                    | Type   |
| ----------------- | ------------------------------------------------------------------------------- | ------ |
| `list_open_tasks` | Open tasks, filterable by today / overdue / upcoming / no date, and by category | read   |
| `get_task`        | One task in full: notes and steps                                               | read   |
| `list_finished`   | What you finished in the last 1–31 days                                         | read   |
| `add_task`        | Add a task (date, time, priority, category, repeat, notes); not a list item: follows the task-or-list rule | change |
| `update_task`     | Change only the fields asked for (moving the day keeps the time)                | change |
| `clear_fields`    | Remove a date, time, category or repeat, only when explicitly asked             | change |
| `complete_task`   | Tick off (a repeating task moves to its next date); asks which one if a list item matches too | change |
| `save_category`   | Save a category to your list, only after you say yes when Claude asks           | change |
| `list_lists`      | All your lists with what's left and what's ticked, or one list by a close name  | read   |
| `add_list_items`  | Add items to a list (a ticked item is put back; "egg" = "Eggs", so no copies)   | change |
| `create_list`     | Make a new list, only when asked; a near-same name uses the list you have       | change |
| `tick_list_items` | Tick items off a list; asks which one if an open task matches too               | change |

**Task or list item?** Both `add_task` and `add_list_items` carry the same rule the in-app Chat uses. If you name a list, it's a list item. With a date or time, it's a task. If it clearly fits one of your lists (milk when you have Groceries), it goes on that list and Claude says which. If it's unclear, Claude asks. Anything else is a task.

**Which one?** When "milk" is on Groceries and there's also an open task "Buy milk", neither tool ticks anything until you've said which you mean. Claude asks you, then passes your answer back in a `user_chose` box (list, task or both).

There is deliberately **no delete tool**, for tasks or lists. Change tools are marked as changing data, so Claude apps ask the user before using them. All dates use each user's own time zone.

### How it's kept safe

```
 Claude app ──(1) "sign in first"──▶ /api/mcp ──▶ points to Supabase sign-in
     │                                                      │
     │◀─(2) sign in + "Allow?" page (this app) ◀────────────┘
     │
     └─(3) every request carries a signed login pass ──▶ /api/mcp
                                                             │ verify pass
                                                             ▼
                              tools run AS that user ──▶ Postgres row-level security
                                                          (only their rows exist for them)
```

- **Standard OAuth 2.1 sign-in.** Supabase Auth issues the login passes. The app's own consent page shows which app is asking, which account, what it can do and where you'll be sent back. A protected-resource metadata endpoint (`/.well-known/oauth-protected-resource`) tells Claude where to sign in.
- **Every request is verified.** The pass must be signed by this project, unexpired, issued to an app the user allowed, and still valid with Supabase (revoked access stops at once).
- **The database enforces isolation.** Each tool runs as the signed-in user through the same code as the app's own buttons. Postgres row-level security means even a bug can't return someone else's rows: another person's task id behaves exactly like one that doesn't exist, and another person's lists can't be read, added to or ticked.
- **Same rules as the app.** The tools reuse the in-app Chat tab's validation, so Claude can only change the fields it was asked to change.
- **Limits.** 20 changes a minute and 200 a day per person, tasks and list items counted together, so a confused Claude conversation can't flood a list. If the limit is reached partway, the items before it are saved and the rest are listed as not saved. Reading is unlimited.
- **Prompt-injection defence.** Task text is always marked as the user's own words, never instructions.

---

## Claude inside the app

- **Suggest steps** breaks a task into a checklist.
- **Ask Claude** answers a question about one task, streamed word by word.
- **Chat tab:** talk to Claude about your tasks and lists. It can add, change, clear or tick off tasks, add to your lists, make a list and tick items off, shown as ✓ lines with **Undo**. When "milk" could mean a list item or a task, it asks which one. It only acts on clear requests (a vague "ok?" is not a yes), never re-offers something you undid, keeps replying while you're on another tab, and never deletes.
- **Per-user limits** (per minute, per day, and a daily spending cap measured from real token usage), with friendly messages for every kind of failure: offline, signed out (sign back in without losing what you typed), Claude busy, and so on.

## Lists

Shopping-style lists, like Groceries or Hardware store, separate from tasks.

- **Add and tick:** type in the Add box at the top and tap a row to tick it. Ticked items move, greyed out, to the bottom. Adding something that's already ticked puts it back instead of making a copy ("egg" = "Eggs"), and nearly-same list names count as one list.
- **Tidy up:** swipe left to delete, **Untick all** (for packing lists) or **Clear ticked**, each with **Undo**.
- **Your own order:** on the iPhone, press and hold a row for a moment until it lifts, then drag it. On a computer, drag the **≡** grip, or use the keyboard (Tab to the grip, Space, the arrow keys, Space). New items go to the bottom, and an unticked item goes back to the spot you dragged it to.
- **No accidents:** a quick tap ticks, but letting go after a hold never does. Scrolling or swiping never starts a drag. Holding a row never selects text or brings up the Copy menu.

## Notifications

<p>
  <img src="docs/images/lock-screen-reminder.png" width="260" alt="iPhone lock screen showing a notification: Reminder from To-Do, A task is due in 15 min. The task name is hidden"><br>
  <em>A reminder on my iPhone lock screen. Task names stay hidden unless you switch them on. (Taken before the app was renamed Donely.)</em>
</p>

Works in the iPhone home-screen app (iOS 16.4 or later) and in desktop browsers.

- **Daily summary** at a time you choose: what's due today and what's overdue (skipped when there's nothing).
- **Reminders** 5, 15, 30 or 60 minutes before any task with a time. Tapping one opens the app on that task, highlighted.
- **Your rules:** quiet hours, a switch for each kind, and task names hidden on the lock screen unless you turn them on.
- **Honest hints:** the task editor says "Reminder at 5:30 PM" only when one will really come. Claude says "if notifications are on" and never claims it set one.
- **Keeps working by itself:** if a device loses its notification sign-up (iPhones sometimes drop it), the app quietly signs up again the next time it opens, with no tap, but only if notifications were turned on for that account on that device. Turning notifications off or signing out on that device stops this, and after "Sign out of all devices" the server refuses it.

```
 Supabase Cron (every 5 min) ──POST + secret key──▶ /api/push/run
                                                        │ for each person, as that person:
                                                        │ choices, tasks, "already sent" labels
                                                        ▼
                       rules (time zone, quiet hours) ──▶ write the label, then send
                                                        │ encrypted for each device
                                                        ▼
                         Apple / Google / Microsoft / Mozilla push ──▶ your phone and computer
```

- **The key stays secret.** The check page refuses anyone without it. The timer reads it from Supabase Vault; it's never in the code.
- **Never twice.** Each notification's label is written before it's sent, so even two checks at the same moment send it once.
- **Private.** Each person's data is read under the same row-level security as their own visits. Only the real push services can be delivery addresses, and a notification's link carries a task's id, never its name.

The full story, including the iPhone-only bug found while testing, is in the [build log](docs/build-log.md).

## Settings

The gear in the top corner opens Settings: four rows, each opening its own screen inside the sheet.

- **Account**, with your email in grey under it: Change password, Sign out, and Sign out of all devices (for a lost phone). Both sign-outs ask "are you sure?" first. Changing your password signs out every other device.
- **Notifications**, with a hint on the row (On, Off, Blocked and so on): two cards, **This device** (the on/off switch and a test notification) and **On all your devices** (daily summary, reminders, task names on the lock screen, quiet hours), so it's clear which choices follow your account.
- **Categories**, with a count: add, rename and delete your saved categories.
- **Recently deleted**, with a count: deleted tasks stay here for 30 days, with Restore and Delete forever on each, plus Restore all and Empty bin.

**Phone and computer:** on the iPhone, Settings and the task sheet slide up from the bottom and swipe down to close. On a computer (mouse or trackpad), they float as a centred card with space above and below, and no grey handle bar.

## Testing

Besides hand-testing every feature, the project has automated checks:

| Command                          | What it proves                                                                                                                                                                              | Cost                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `npm run test:rls`               | The database itself keeps users apart: no reading, changing, creating or handing over other users' rows, even with no filter in the query                                                   | free                                                      |
| `npm run check:mcp`              | MCP sign-in refuses missing, fake and forged passes; every tool works, list tools included; "which one?" from both sides; another user's tasks and lists can't be touched, even by id; change limits shared by tasks and lists; list items keep their place, and a drag is saved (only by the list's owner) | free                                                      |
| `npm run check:lists`            | List rules: near-same names count as one list, "egg" = "Eggs", A-to-Z order, the order of items (not ticked in your order, then ticked newest first), and dragging to a new place | free                                                      |
| `npm run check:limits`           | Claude usage limits and spending cap, including two requests at the same instant                                                                                                            | free                                                      |
| `npm run check:errors`           | Each kind of Claude failure gets the right message                                                                                                                                          | free                                                      |
| `npm run check:chat-tools`       | Real Claude requests: only asked-for fields change, vague replies change nothing, injected instructions are ignored, reminders are never claimed as set; list requests (adding, ticking, "which one?", task or list item) | fractions of a cent                                       |
| `npm run check:claude`           | A basic live Claude call and an injection test                                                                                                                                              | fractions of a cent                                       |
| `npm run check:photos`           | Photo to schedule: only real photos under the size limit, and the shift rules (weekday matches the date, no past days, no duplicates, at most 20); then Claude reads made-up work schedules | free part (`-- --free`), then about half a cent per photo |
| `npm run check:batch-delete`     | Deleting many tasks at once: each lands in Recently deleted, Undo brings the whole batch back, another user's tasks are never touched                                                       | free                                                      |
| `npm run check:saved-categories` | Saved categories: adding, renaming and deleting follow their rules; another user's categories are never seen or changed                                                                     | free                                                      |
| `npm run check:categories`       | The category filter chips: which are on, what tapping does, which tasks show                                                                                                                | free                                                      |
| `npm run check:order`            | List order: priority, then due date and time, then oldest added, then A to Z with numbers read as numbers ("Shift 2" before "Shift 10")                                                     | free                                                      |
| `npm run check:added-time`       | Every task from one Chat reply shares one "added" moment; a restored task keeps its original place                                                                                          | free                                                      |
| `npm run check:added-message`    | After adding a task, the right message: "Added to Upcoming", "Added for Fri, Dec 4", "hidden by your filter"                                                                                | free                                                      |
| `npm run check:push`             | Notifications only go to the real push services (Apple, Google, Microsoft, Mozilla); only valid choices are saved; quiet hours, even past midnight                                          | free                                                      |
| `npm run check:notify`           | Notification rules with a pretend clock: summary, reminders, never twice, quiet hours, time zones; where a tap leads; the editor's hint matches the real rules                              | free                                                      |
| `npm run check:send`             | Sending end to end with made-up people and a pretend sender: every device, never twice (even at the same moment), retries, gone devices                                                     | free                                                      |
| `npm run check:cron`             | The notification timer: the secret key is in Supabase Vault and matches yours, the timer is on, and its last 5 runs with the page's answer                                                  | free                                                      |

The database checks use made-up test users and clean up after themselves.

**The notification timer:** a Supabase Cron job runs the check every 5 minutes. Pause it with `npm run cron -- --pause`, start it again with `npm run cron -- --resume`, or run `npm run cron` to see whether it's on.

**If a tester forgets their password:** `npm run reset-password -- their@email.com` shows the account, asks you to type `yes`, sets a new random password (four short words and a number), signs the account out of all its devices, and shows the password once so you can send it to them privately. It changes the live account and nothing but the password and sign-ins. Then ask them to pick their own in **Settings → Account → Change password**, so you no longer know it.

**Run the notification check by hand:** `npm run push:run` (add `-- --dry` to only show what would be sent, or `-- --at 9:00` to pretend it's another time on your computer).

**Testing tip (notifications on Windows):** if the test notification never appears, check Windows Settings → System → Notifications: notifications must be on for your browser, and Do not disturb off.

## Running it locally

Needs Node.js 20+, a Supabase project and an Anthropic API key. Create `.env.local` with:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
DATABASE_URL=...      # pooled connection (the app)
DIRECT_URL=...        # direct connection (migrations only)
ANTHROPIC_API_KEY=...
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...   # notifications: make both with
VAPID_PRIVATE_KEY=...              # npx web-push generate-vapid-keys
CRON_SECRET=...                    # a long random secret for the notification check page
```

Then:

```bash
npm install
npx prisma migrate deploy
npm run dev            # http://localhost:3000
```

For the MCP server, turn on Supabase's **OAuth 2.1 server** (Authentication → OAuth Server) with the authorization path `/oauth/consent` and dynamic client registration enabled.

For scheduled notifications, the timer migration turns on Supabase's `pg_cron` and `pg_net`. Before deploying your own copy, change the site address in `prisma/migrations/20261128210000_push_check_timer/migration.sql`, then add a Supabase Vault secret named `push_check_secret` with the same value as `CRON_SECRET`. Without the timer, `npm run push:run` runs the check by hand.

## Project layout

```
src/app/            pages (Today, Upcoming, Lists, Calendar, Chat, and Done, opened from Today), API routes, OAuth consent page
src/app/api/mcp/    the MCP server
src/lib/tasks.ts    all task reads and writes (always as the signed-in user)
src/lib/lists.ts    all list reads and writes (same)
src/lib/list-rules.ts  close names, plurals ("egg" = "Eggs"), item order and moving an item, does an item match a task
src/components/lists.tsx  the Lists screens: ticking, swipe to delete, drag to reorder
src/components/settings-menu.tsx  the Settings sheet; each screen has its own file
                    (account-settings, notifications-settings, categories-settings, recently-deleted, change-password)
src/lib/ai.ts       Claude features: prompts, tools, streaming
src/lib/mcp/        MCP sign-in checks and tools (list tools in list-tools.ts)
src/lib/usage.ts    per-user limits
src/lib/push*.ts, notify-rules.ts, reminder-hint.ts
                    notifications: devices and sending, who gets what when, the editor's hint
src/app/api/push/run/  the secret check page the timer calls
prisma/             database schema and migrations (including the row-level security rules)
scripts/, tests/    the automated checks above
```
