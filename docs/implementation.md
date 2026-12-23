# Cadence by AAPMOR: Implementation

| | |
|---|---|
| **What this is** | How the app is built: architecture, code layout, the main mechanisms behind each feature, configuration, and known gaps. |
| **Companion docs** | `docs/design.md` covers *what* the product does and why (roles, rules, decisions, open questions). `docs/deployment.md` covers Vercel setup. |
| **Checked against** | Branch `trial`, commit `b008833` plus the gap fixes of 2026-12-17 (§13) |

---

## 1. Health check (2026-12-17)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Passes, 0 errors |
| `npx eslint src --quiet` | Passes, 0 errors |
| `npm run build` (the command Vercel runs) | Passes: compiled in 5.8 s, 26 routes, no prerender errors |
| Automated tests | **None, by decision** (2026-12-17). Checks are typecheck, lint, build and manual browser testing. |
| Manual browser checks | Done for each feature as it was built (sidebar, search, sprint start and complete dialogs, reports, side panel and others). There has been no full end-to-end pass since the last commit. |

---

## 2. Technology

| Layer | Choice | Notes |
|---|---|---|
| Framework | **Next.js 16.5.1**, App Router | `cacheComponents: true` (Partial Prerendering) and `partialPrefetching: true` in `next.config.mjs`. Dev and build run with `--webpack`. |
| UI | **React 19.3**, **Tailwind CSS 4.3** | No component library. Font: Plus Jakarta Sans (Geist Mono for code). |
| Language | TypeScript, `strict` | |
| Database | **MongoDB** (Atlas), driver 7.x, database `PMP` | One client per server instance (`src/lib/db/mongo.ts`). Files are stored in GridFS. |
| Validation | **zod 4** | Every server action parses its input. |
| Email | **nodemailer** over SMTP | |
| Hosting | **Vercel** (region `bom1`) plus Atlas | `vercel.json`, daily cron. Node 22. |

---

## 3. Architecture

### 3.1 Request flow

```
Browser
  │
  ▼
src/proxy.ts ── no `pmp_session` cookie? → redirect /login   (fast and optimistic; no DB access)
  │
  ▼
app/(app)/layout.tsx → AppShell (sidebar, header, search, bell)
  │
  ▼
page.tsx ── renders a <Suspense> boundary around an async view component
  │
  ▼
requireUser()  (src/lib/auth/dal.ts; memoised per request with React cache())
  │   reads the cookie → sessions (SHA-256 of the token) → users (AuthX format) → role
  ▼
src/lib/services/*  ── queries and shaping; permission helpers from src/lib/auth/permissions.ts
  │
  ▼
getDb()  (src/lib/db/mongo.ts) ── MongoDB "PMP"
```

**Writes** go through **server actions** (`'use server'` files, next to the route that uses them, e.g. `tasks/[code]/actions.ts`). Each action:

1. calls `requireUser()`;
2. parses its input with zod;
3. checks permission with a `can…()` function;
4. writes the change **and** its `activity` row (the audit log, which also feeds ticket History) in one
   MongoDB transaction, through `inTransaction()` in `src/lib/db/transaction.ts`, so both are saved or neither is;
5. calls `refresh()` from `next/cache` so the current page re-renders with the new data.

In-app notifications are written after the transaction commits. Slow side effects (Teams posts and emails) run
after the response, through `after()` from `next/server`. A failure there never fails the change. Side effects
never go inside a transaction, because the driver may run a transaction's body more than once on a transient error.

The only write without a transaction is an attachment upload or delete: GridFS files can't join a transaction, so
the audit row is written just after the file.

### 3.2 Next.js 16 rules this code follows

- **Every data read sits inside `<Suspense>`.** With Cache Components, anything reading cookies, the database or the clock is dynamic, and must stream inside a boundary.
- **`getDb()` calls `io()` first.** The MongoDB driver reads the clock internally, and `io()` tells Next that I/O follows. Route handlers that must run on every request call `connection()`.
- **Database time comparisons use `$$NOW`** inside `$expr` (for example session expiry), instead of `new Date()` during render.
- **Route props** are typed with the generated `PageProps<'/route'>`. Run `npx next typegen` after adding or removing routes.
- **`'use server'` files export only async functions.** Shared constants live in plain modules (for example `src/lib/sprints/review.ts`).
- **A constant exported from a `'use client'` file is a client reference** when imported on the server. Shared class strings live in plain modules (`sidebar-classes.ts`).
- **`proxy.ts` replaces `middleware.ts`.** It must not import app modules, so it holds the cookie name as a literal.

---

## 4. Code map

```
src/
  proxy.ts                    optimistic session-cookie gate
  instrumentation.ts          applies the optional DNS override at server start
  app/
    layout.tsx, globals.css   fonts, theme tokens (@theme), keyframes
    login/                    sign-in page ("Continue with AuthX"); authx/route.ts for the AuthX hand-off
    (app)/                    every signed-in screen (route group; layout = AppShell)
      page.tsx                role-based dashboard
      actions.ts              sign out
      search/actions.ts       header quick-find
      backlog/, projects/, tasks/[code]/, people/[id]/, profile/,
      notifications/, approvals/, create/{project,work-item}/
      projects/[code]/        releases (index), backlog, board, reports, poker, settings,
                              releases/new, releases/[number], sprints/new, sprints/actions.ts,
                              live-actions.ts (change marker for live refresh)
    api/cron/reminders/       daily reminders job (Vercel Cron)
    attachments/[id]/         streams a GridFS attachment
    avatars/[userId]/         streams an uploaded avatar
  components/
    layout/                   AppShell, collapsible sidebar, nav sections, search palette, menus
    board/                    board DnD, card, sprint switcher, ticket side panel
    backlog/                  backlog list, sprint Start and Complete dialogs
    tasks/                    task-detail (the shared ticket view), editable fields, status menu,
                              comments, attachments, approvals, icons
    dashboard/, reports/, poker/, projects/, people/, notifications/, create/, forms/, ui/
  lib/
    auth/                     session, dal (requireUser), permissions, roles, login mode
    authx/                    directory (people from PMP.users), roles (access codes), token (JWT)
    db/                       mongo client, transactions (inTransaction), indexes, collection names, document types, DNS override
    services/                 all reads and the larger writes (board, backlog, tasks, releases,
                              sprint-reports, sprint-next, approvals, notifications, poker,
                              teams, profile, dashboards, workflow, project-roles…)
    tasks/, sprints/, poker/, teams/, email/, attachments/, avatars/, projects/, people/
    format.ts, mentions.ts, app-url.ts
scripts/
  import-authx-users.mts      replaces PMP.users with an AuthX export (EJSON)
  migrate-task-keys.mts       one-off: task keys to P<n>-<serial>
  seed-demo-release.mts       demo release and sprint data
```

---

## 5. Routes

| Route | Purpose |
|---|---|
| `/login`, `/login/authx` | Sign-in (§7) |
| `/` | Dashboard, which differs by role |
| `/projects`, `/projects/[code]` | Project list; project page with Releases |
| `/projects/[code]/backlog` | Sprints and backlog; Start and Complete sprint |
| `/projects/[code]/board` | Sprint board; `?task=P1-0004` opens the ticket side panel |
| `/projects/[code]/reports` | Burndown and velocity |
| `/projects/[code]/poker`, `/poker/[id]` | Planning poker |
| `/projects/[code]/settings` | Scrum Masters, approval steps, Teams channel |
| `/projects/[code]/releases/new`, `/releases/[number]`, `/sprints/new` | Release and sprint creation; release detail |
| `/backlog` | Every project's backlog on one page |
| `/tasks/[code]` | Full ticket page |
| `/people/[id]`, `/profile` | Person profile (`/profile` redirects to your own) |
| `/notifications`, `/approvals` | Notification list; approvals inbox |
| `/credits` | Credit points: your points, leaderboard, rules (Managers edit the values) |
| `/calendar` | Month calendar of due dates, sprints, releases, deadlines and leave; add and remove leave; `?task=` opens the ticket side panel |
| `/create/work-item`, `/create/project` | Create forms |
| `/create/import`, `/create/import/sample` | Bulk ticket import from Excel; the sample workbook (`?project=`) |
| `/attachments/[id]`, `/avatars/[userId]` | File streaming (route handlers) |
| `/api/cron/reminders` | Daily job |

---

## 6. Data model

Document types are in `src/lib/db/types.ts`; collection names in `src/lib/db/collections.ts`.

| Collection | Holds | Written by |
|---|---|---|
| `users` | People in **AuthX's own format** (`EmpId`, `FullName`, `Email`, `Access[]`, `Active`, `lastWorkingDate`, …). **Read-only for the app.** | `scripts/import-authx-users.mts` only |
| `userSettings` | Per-person app settings keyed by EmpId: avatar, email on or off | Profile actions |
| `sessions` | `{ empId, tokenHash, expiresAt }` | Sign-in and sign-out |
| `projects` | Code, number, template, statuses (with `requiresApproval`), `scrumMasterIds`, `taskCounter` | Create project, settings |
| `releases`, `sprints` | Release R1…; sprint state `planned → active → closed`, plus `startedAt`, `committedPoints`, `completedAt`, `completedPoints` | Release and sprint actions |
| `tasks` | Key `P<n>-<serial>`, type, status, assignee, reporter, sprint, release, points, `watcherIds`, `approval` | Task actions |
| `comments` | Body with `@[Name](EMPID)` mentions | Task actions |
| `activity` | Append-only audit log: `{ actorId, action, entityType, entityId, before, after, at }` | Every write |
| `notifications` | One row per recipient per event, with an optional per-day `dedupeKey` | `services/notifications.ts` |
| `poker_sessions` | Items, votes and a `version` counter for optimistic concurrency | `services/poker.ts` |
| `teams_channels` | Encrypted webhook URL, events and last post result, one per project | `services/teams.ts` |
| `credits` | One credit award: person, rule, points, project, ticket or sprint, unique `sourceKey` | `services/credits.ts` |
| `settings` | App-wide settings; `_id: "credits"` holds the points per rule and the blocker SLA | Credits page (Managers) |
| `leaves` | Someone's leave: person, first and last day, type, note, who added it (informational) | `services/leave.ts` |
| GridFS `attachments`, `avatars` | Files | Attachment and avatar actions |

**Identity:** people are identified everywhere by their **AuthX EmpId** string (for example `E0007`), not by an ObjectId. That covers `assigneeId`, `reporterId`, `actorId`, `watcherIds` and `scrumMasterIds`.

**Task keys:** `P<projectNumber>-<serial padded to 4>`. The serial comes from an atomic `$inc` on `projects.taskCounter` (`src/lib/tasks/task-key.ts`), so keys never collide and never change.

**Dates:** sprint and due dates are stored as UTC midnight of the calendar day. "Today" is computed in `APP_TIME_ZONE` (default `Asia/Kolkata`).

**Indexes** are listed in one place, `src/lib/db/indexes.ts` (28 indexes, including 4 on `credits` and 2 on `leaves`), and created when a server instance first
connects (a no-op when they exist; failures are logged, never block a request). `npm run db:indexes` does the same
by hand and reports failures. Among them:
- `sessions`: unique `tokenHash`, and a TTL on `expiresAt`, so MongoDB deletes expired sessions.
- `tasks`: unique `taskCode` and `(projectId, seq)`; `sprintId`, `parentId`, `epicId`, `(projectId, type)`, `(assigneeId, updatedAt)`.
- `releases (projectId, number)` and `sprints (releaseId, number)`, both unique, settle numbering races.
- `activity`: by ticket (History), by project and action (reports), by actor (profiles).
- `users.EmpId` and `userSettings.empId` unique; `projects.projectCode` and `projectNumber` unique.

`notifications` (including a 90-day TTL on `readAt`), `poker_sessions` and `teams_channels` indexes are created by
their own services.

**The earlier build's data** (old collections, `PRJ-*` projects and counters) is no longer in `PMP` (checked
2026-12-17). The only counter left is `cpmProjectNumber`, which numbers new projects.

---

## 7. Authentication, sessions and roles

| Piece | File | How it works |
|---|---|---|
| AuthX sign-in | `app/login/page.tsx`, `app/login/authx/route.ts`, `lib/authx/token.ts` | The only way in. "Continue with AuthX" goes to `AUTHX_LOGIN_URL?redirect_uri=…`; AuthX returns to `/login?token=<JWT>`, which hands it to the route. The token's format, `exp` and `nbf` are checked, but **not its signature**: AuthX doesn't share its signing key, so `AUTHX_JWT_SECRET` was removed (2026-12-20). **Only the EmpId is taken from the token**: access and role are read from our own `users` collection (next rows). The session lasts until the token's `exp`. |
| Sessions | `lib/auth/session.ts` | A random token in the HttpOnly cookie `pmp_session`; only its SHA-256 is stored. Lifetime is 12 hours. Every request re-reads the person, so a role change or lost access applies on the next page load. |
| "Active user" | `lib/authx/directory.ts` | `Active != false` and an empty `lastWorkingDate` (AuthX), plus Cadence access (next row). |
| Sign out | `app/logout/route.ts` | A full-page POST to `/logout` (from the profile menu; other sites are refused by Origin). Deletes the session in the database, expires Cadence's cookies and sends `Clear-Site-Data: "cache", "cookies", "storage"` so the browser drops every cookie, local storage (sidebar choices) and cache for the site. |
| Local sign-in without AuthX | `lib/auth/session.ts` (`devSignInAs`, `startDevSession`), `app/login/authx/route.ts`, `proxy.ts` | With `DEV_SIGN_IN_AS=<EmpId>` in `.env.local`, `npm run dev` signs you in as that person without AuthX (opening any page goes straight in). Only when `NODE_ENV` is `development` and not on Vercel; ignored by `next build`/`next start`. The person still needs Cadence access. After signing out, the sign-in page shows a local-only **Sign in as** picker (everyone with Cadence access) and **Use AuthX instead** (`/login/authx?authx=1`) for real credentials. |
| Sign-in token reuse | `lib/auth/session.ts` (`startSessionFromAuthx`), `app/login/authx/route.ts` | AuthX hands back the same token for its whole session. A token's first use always signs in; a reuse only when this browser pressed Sign in in Cadence in the last 10 minutes (`cadence_sign_in` cookie, HttpOnly, Lax, path `/login`). A token pasted from history, a log or a link is refused. `/login?token=` is forwarded to `/login/authx` by the proxy with one HTTP 303. |
| Access level | `lib/authx/directory.ts` (`effectiveLevel`), `lib/services/access.ts` | What an Admin set on the **Access** page (`access` collection, `_id` = EmpId; `none` = removed) wins. With no `access` document, the AuthX code decides (row below). Levels: Admin, Manager, Scrum Master, Team Lead, Employee; Admin works as a Manager who can also manage Admins (`isAdmin`, `canManageAdmins`); Managers manage every other level. Re-importing AuthX users never undoes Access-page changes. |
| Roles | `lib/authx/roles.ts` | `AAP-SPM-ADMIN` and `-MGR` → Manager, `-SM` → Scrum Master, `-LEAD` → Team Lead, `-USER` → Employee. With several codes, the highest wins. The prefix comes from `AUTHX_PROJECT_CODE` (default `AAP-SPM`). |
| Permissions | `lib/auth/permissions.ts` | One pure function per action (`canEditTask`, `canMoveToDone`, `canManageReleases`, `canApprove`…). Project-scoped rights go through `runsProject(user, project)`: true for a Manager, or for a Scrum Master listed in `project.scrumMasterIds`. The UI hides controls, and **the server action checks again**. |

---

## 8. Features: how each one is implemented

### 8.1 App shell and theme
- **Theme** (`globals.css`): a brand violet scale (`brand-50` … `brand-900`), a lavender gradient background, `shadow-card` and `shadow-pop`, and a `card` utility. Pages sit in `card` containers.
- **Collapsible sidebar** (`components/layout/sidebar.tsx`):
  - Collapsed by default to a 72 px icon rail. It expands to 256 px on hover, on keyboard focus, or when pinned.
  - Two settings, saved in localStorage through `useSyncExternalStore`: `pmp.sidebar.pinned` and `pmp.sidebar.hoverExpand`.
  - When pinned, a spacer reserves the width so content moves over. When hover-expanded, it floats over the page with a shadow.
  - Below 1024 px it becomes a drawer: a menu button, a backdrop, Escape to close, and it closes on link click.
  - Labels fade with `COLLAPSIBLE_TEXT`; `RAIL_ROW` centres the icons in the rail.
- **Sprints and Projects accordions** (`nav-section.tsx`): headings with an icon. Each section's open state is saved (`pmp.sidebar.section.<id>`). The height animates with `grid-template-rows`, and a closed section is `inert`.
- **Dropdowns** (`components/ui/dropdown-details.tsx`): native `<details>` with JavaScript added to close on an outside pointer-down, on Escape (focus returns to the toggle), and after a choice. Used by Switch sprint, the backlog ⋯ Move menu and the release Create menu.

### 8.2 Projects, releases and tickets
- **Create project** (Managers): a template (`scrum`, `kanban`, `simple`) sets the default statuses (`lib/projects/defaults.ts`). Each status belongs to one of the categories `todo`, `in_progress`, `done`.
- **Create work item** (everyone): story, bug, spike, task or epic. Sub-tasks are added from the parent ticket.
- **Ticket view** (`components/tasks/task-detail.tsx`): one shared server component in two variants:
  - `page`: the full `/tasks/[code]` page, two columns.
  - `panel`: the board side panel, one column, with headings one level lower.
  - Fields are edited in place (`EditableField` → `updateTaskField`, with a per-field whitelist in `lib/tasks/editable.ts`).
  - Also on the ticket: the status menu, sub-tasks, attachments, comments with @mentions, and History built from `activity` (`services/task-history.ts`).
- **The Done gate:** only `runsProject` users can move a story, bug, spike or task into a Done status, or reopen it. Sub-tasks stay with their assignee. This is enforced in the status menu, in board drag-and-drop, and on the server.

### 8.3 Board
- Statuses are columns and assignees are lanes. Quick filters (assignee, type, mine, recent) and collapsed columns live in the URL (`services/board.ts`, `parseBoardFilters`).
- **Drag and drop** (`components/board/board-dnd.tsx`) refuses drops the user may not make, for example into Done or while a ticket awaits approval.
- **Sprint switcher** lists open sprints. A days-left chip turns amber in the last 3 days and red when overdue (`lib/sprints/time-left.ts`).
- **Ticket side panel:**
  - A card title links to the same board URL plus `?task=<key>`, with `scroll={false}`.
  - `BoardTaskPanel` (in the board page) reads the parameter and renders `TaskSidePanel` (client: fixed on the right, slide-in animation, Esc and × close it, focus moves into it) around `TaskDetail variant="panel"`.
  - The panel streams in its own `<Suspense>`, keyed by ticket, so the board isn't re-blocked.
  - **Open full view** opens `/tasks/<key>` in a new tab.
  - Server actions call `refresh()`, so edits in the panel update both the panel and the board.
- **Live refresh** (`components/projects/live-refresh.tsx`):
  - Every 30 s while the tab is visible, it compares a cheap change marker made of counts and the latest `updatedAt` (`services/project-version.ts`, `live-actions.ts`), and refreshes only if something changed.
  - It skips while the user is dragging, typing or has a dialog open.

### 8.4 Backlog and sprints
- **Backlog** (`services/backlog.ts`, `components/backlog/backlog-list.tsx`): open sprints first (active, then planned), then the backlog. Items move by drag and drop or the ⋯ Move menu, and sub-tasks move with their parent (`moveTaskToSprint`).
- **Create sprint**: numbered within its release (unique index plus retry on clash). The default name is `R<n> Sprint <m>`.
- **Start sprint** (`projects/[code]/sprints/actions.ts → startSprint`, dialog in `sprint-actions.tsx`):
  - Only one active sprint per project.
  - The dialog confirms dates (default 14 days) and the goal.
  - It records `startedAt` and `committedPoints`. A state guard in the update makes a double submit harmless.
- **Complete sprint** (`completeSprint`):
  - Refused while any item is **In Review** (`isReviewStatus`: id `in_review`, or a name containing "review").
  - Done items stay in the closed sprint. Unfinished items and their sub-tasks move to a chosen planned sprint, a newly created next sprint (`services/sprint-next.ts`: same release, name counted up, same length, starting today), or the backlog.
  - It records `completedAt` and `completedPoints`, plus a `task.sprint_changed` activity row for each moved item.
- A sprint never closes by itself. Past its end date it shows as overdue, and its Scrum Masters get daily reminders.

### 8.4a Bulk ticket import (`/create/import`)
- **Opened from** Create → Import from Excel, or Import tickets on a project's backlog. Anyone who can create a ticket can import. Excel (.xlsx) only.
- **Sample workbook** (`lib/import/sample.ts`): built per project, with dropdowns for type, priority, people and epics, and a "How to fill" sheet. The columns live in `lib/import/columns.ts`. **Type, Summary and Priority are required**; an empty required cell turns red in Excel.
- **Limits**: 200 tickets and 2 MB per file. A workbook that would unpack to over 30 MB is refused.
- **Check** (`services/import-tickets.ts → checkImport`): every row is checked with the same field rules as the ticket page (`EDIT_VALUE`), and every problem is listed by its row number. An epic can be named by key or summary, including one in the same file. Repeated summaries and past due dates are warnings only.
- **Import**: the file is read and checked again on confirm. All tickets are created in one transaction, or none are. They go to the backlog in the first status, in file order.
- **Notifications**: an assignee given several tickets gets one notification, and Teams gets one post (the "Ticket created" event).
- Reading and writing workbooks uses `exceljs`. `package.json` overrides its `unzipper` and `uuid` with patched versions; keep those overrides.

### 8.5 Reports (`/projects/[code]/reports`)
- **Data** (`services/sprint-reports.ts`):
  - The sprint in focus: the one picked, else the active sprint, else the next planned one, else the latest completed. The previous completed sprint is shown beside it.
  - **Burndown** rebuilds each ticket's sprint membership, status and story points at any moment from the activity log (`task.sprint_changed`, `task.status_changed`, and `task.updated` rows that changed `storyPoints`, including planning poker), in `src/lib/sprints/timeline.ts`. Scope added or removed mid-sprint is counted, and re-estimating later doesn't redraw the past.
  - Points are measured at the start (`startedAt`, or the first day for older sprints) and then at the end of each day in `APP_TIME_ZONE`. The ideal line runs from the starting scope to zero.
  - A completed sprint is measured 1 ms before `completedAt`, because unfinished work moves out at that instant.
  - **Velocity** shows committed against completed points for recent completed sprints, plus a "so far" bar for the active sprint, which is left out of the average.
- **Charts** (`components/reports/charts.tsx`):
  - Hand-written SVG, sized with a ResizeObserver.
  - Brand violet and teal series colours, validated with the dataviz palette checker. The ideal and average lines are neutral grey.
  - Hover crosshair and tooltip; arrow-key reading; a "Show data table" for each chart.

### 8.6 Dashboards (`/`)
- Everyone sees **Today** (`services/today.ts`, `components/dashboard/today.tsx`), which replaced the static Introduction: a greeting with the date, counts of overdue, due-today and in-progress tickets, a half-donut of their open work items by **Overdue / To do / Ready / In progress / In review** (overdue wins; Ready and In review are matched by status name, other statuses by category), the active sprint they have most work in (day x of y, points left, health), and their credit points this month with leaderboard rank. Chart colours are validated together (dataviz palette check).
- Everyone sees **Assigned to Me** (8 per page) and their recent activity. Team Leads and Employees also see their progress over 30 days.
- **Scrum Master** (`services/scrum-dashboard.ts`): sprint health with a burndown, team load and ready to close, for the projects they run.
- **Manager** (`services/manager-dashboard.ts`):
  - Shows: portfolio health, the release timeline, overdue and at-risk items, workload, the throughput trend, and approvals waiting.
  - Placeholders: risks, budget, allocation.

### 8.7 Search (header, Ctrl+K / ⌘K / `/`)
- `search/actions.ts → searchEverything` returns up to 8 tickets, 5 projects and 5 people:
  - Tickets match by key (so `p1-4` finds `P1-0004`) or by title; an exact key match comes first.
  - Projects match by name or code.
  - People match by name, email or EmpId (`searchPeople`), among active users only.
- `components/layout/search-palette.tsx` is a native `<dialog>` with an ARIA combobox and listbox, results grouped by kind, and ↑/↓ and Enter to choose.
  - Typing is debounced by 180 ms.
  - Stale responses are ignored through a request counter.
  - The dialog closes on navigation.
- Not built: a full results page, filters, searching descriptions or comments, and a text index.

### 8.8 Notifications, email and reminders
- **In-app** (`services/notifications.ts`):
  - `notify()` writes one row per recipient, never to the person who caused it, and never fails the triggering action.
  - Audiences: reporter, assignee and watchers. Commenting, being assigned or creating a ticket adds you to its watchers.
  - The bell (`notification-bell.tsx`) polls the unread count every 45 s.
- **Reminders** (due soon, overdue, sprint ending or overdue):
  - Created by `ensureReminders()` when a person opens the app, throttled to once every 15 minutes.
  - Also created by the daily **Vercel Cron** at `/api/cron/reminders` (03:30 UTC). When `CRON_SECRET` is set the route requires `Authorization: Bearer <CRON_SECRET>`, which Vercel sends; without it the route is open (optional for now).
  - `dedupeKey` keeps it to one reminder per item per day.
- **Email** (`lib/email/mailer.ts`, `notification-template.ts`, `services/notification-email.ts`):
  - Only `EMAILED_TYPES` are emailed (assigned, mention, approval needed, rejected, ready to close, due, overdue).
  - Sent over SMTP after the response.
  - Each person can switch email off on their profile.
  - Nothing is sent without SMTP settings.

### 8.9 Approvals
- Whoever runs a project can mark statuses *requires approval* (Settings → Workflow). Moving a ticket into such a status records `task.approval` (pending) and notifies the approvers.
- While a ticket waits, its status is locked (menu, board and server).
- **Approve** moves it to the next status. **Reject** needs a comment and sends it back. The requester can't decide their own request.
- The approvals inbox is at `/approvals`; the logic is in `lib/tasks/approval.ts` and `services/approvals.ts`.

### 8.10 Planning poker
- Started by whoever runs the project, with chosen items and voters. Cards are 1 2 3 5 8 13 21 ? ☕, with a 2-minute round (`lib/poker/cards.ts`).
- Until the reveal the server sends only who has voted, never the values.
- Every change checks `version` (optimistic concurrency) and retries. Open session pages poll every 2 s.
- *Accept* writes the story points to the ticket, which shows in its History.

### 8.11 Microsoft Teams channel posts
- Each project can connect a Teams Workflows webhook in Settings. The URL is encrypted with AES-256-GCM using `TEAMS_WEBHOOK_SECRET`, and only Microsoft webhook hosts are accepted (`lib/teams/webhook-url.ts`).
- Events can be ticked on or off (`lib/teams/events.ts`). Each post is one Adaptive Card (`lib/teams/card.ts`), sent through `after()` with a 10 s timeout and no retry. The last result shows in Settings.

### 8.12 People, avatars and attachments
- **Profile** (`services/profile.ts`): tickets by status, open work, progress over 30 days and the activity log. The activity log is visible to the person themselves, Managers and Scrum Masters.
- **Avatars:** 20 original SVG presets (5 boys, 5 girls, 5 animals, 5 flowers; `lib/avatars/presets.ts`), or an uploaded photo in GridFS `avatars` (up to 1 MB). Stored in `userSettings`.
- **Attachments:** GridFS `attachments`, up to 4 MB each and 10 per ticket. Images, PDF, text, CSV, JSON, ZIP and Office files are allowed; SVG and HTML are refused (`lib/attachments/rules.ts`). Files are streamed by `/attachments/[id]`.

### 8.15 Access (`/access`)

- **Who:** Admins and Managers change access (`canManageAccess`). Only Admins give, change or remove **Admin** access (`canManageAdmins`), so a Manager can't make themselves Admin: Managers don't see Admin in the level lists, and Admin rows are read-only for them. Anyone else gets a 404.
- **Lists** every active person in the AuthX list (`PMP.users`), split into **Has access** and **No access**, with search (name, email, EmpId, job title) and level filters. Each row says whether the level was set in Cadence (by whom, when) or still comes from the AuthX code.
- **Changes:** pick a level to change it; **Give access** for someone without; **Remove** takes it away. Removing access, making someone Admin, and changing your own access ask first (`ConfirmDialog`). The last Admin can't be removed or demoted. Each change and its `accessHistory` row are saved in one transaction; **Recent changes** lists the latest 15.
- **Takes effect** on the person's next request: `getSessionUser` re-reads access every time, and someone whose access is removed is signed out.
- **First Admin:** not needed for day-to-day access (Managers can do it). To have an Admin at all, run `node --env-file=.env.local --experimental-strip-types scripts/grant-admin.mts <EmpId>` once. Giving `AAP-SPM-ADMIN` in AuthX works too.

### 8.14 Calendar (`/calendar`)
- **Data** (`services/calendar.ts`): ticket due dates, sprint start and end dates, release target dates and project deadlines between the first and last day shown. **My work** (default) shows tickets assigned to you plus the sprints, releases and deadlines of projects where you have work or are a Scrum Master; **Everyone** shows all. A project filter narrows either. Archived projects are left out.
- **Page** (`app/(app)/calendar/page.tsx`): a desk calendar. Spiral binding and an illustrated header (`components/calendar/desk-header.tsx`: original SVG landscape, colours by season, pinned right) with the year, month and Previous / Today / Next; a Monday-first grid (tablet and up) with weekends in red; an agenda list on phones. State is in the URL (`month`, `scope`, `project`).
- **Right column:** **Today** (big date, today's items as a checklist with "x of y done" for tickets, then "Coming up" for the next 14 days, fetched separately so it shows whatever month is open) and **On leave today**, with Add leave and a collapsible "Rest of <month>" list.
- **Marks:** each day's first item is a tilted sticky note (handwriting font, colour per kind, with the kind written on it: ticket key, ▶ sprint starts, ■ sprint ends, ◆ release, ⚑ deadline, ◐ on leave); the rest show as coloured dots with "+n" that opens a list. Overdue notes are pink with a red pin; done items are struck through. Today is circled in red.
- **Tickets open in the side panel** (`?task=P1-0004`, the same panel as the board); other items link to their sprint board, release page or project settings.
- **Leave** (`services/leave.ts`, `lib/leave/rules.ts`, collection `leaves`): entered in Cadence for planning only (no approval; formal leave stays with HR). Anyone can add leave for anyone, from **Add leave** under the calendar (who, first and last day, type: annual, sick, personal, half day or other; optional note). At most 90 days per entry; overlapping leave for the same person is refused. Each day shows as ◐ in light green on the calendar, and the month's leave is listed below it with who added it and a **Remove** button (two-step confirm), shown only to the person on leave, whoever added it, and Managers; the server enforces the same rule in the delete filter. Leave shown: everyone's under Everyone; otherwise the people of the projects shown (assignees and Scrum Masters, plus you).
- **Due while on leave:** a ticket due on a day its assignee is on leave gets ⚠ on the calendar, and a warning under its due date on the ticket page and side panel.
- **Updates when leave changes** (`services/leave-updates.ts`, after the response, never failing the change): for every active project the person has tickets in or is a Scrum Master of,
  - a **Teams post** (event **Leave added or removed**, on by default for new channels; existing channels tick it in Settings → Teams) saying who is on leave and when, with up to 5 of their tickets in that project due meanwhile;
  - when added, a **bell notification** (`due_during_leave`, not emailed) for each of their open tickets due during the leave, to the person and the project's Scrum Masters (up to 20 per project; never to whoever added it).

### 8.13 Credit points (`/credits`)
- **Rules** (`lib/credits/rules.ts`): 15 rules with default points; Managers change the values and the blocker SLA on `/credits` (stored in `settings` `_id: "credits"`). New values apply to credits earned from then on. *Delivered within budget* is listed but inactive until budgets exist.
- **Who earns them:** ticket rules go to the assignee; resolving a blocker goes to the resolver; sprint and project rules go to the project's Scrum Masters (the acting Manager when there are none; for project completion, also the Manager who completes it).
- **When** (`services/credits.ts`, all awards after the change is saved, through `safelyAward`, so a credit error never fails the change):
  - *Ticket closed* (status menu, board drag, or approval into Done): story points × value, within its active sprint by the end date, before its due date, critical bug (bug with Urgent priority). Story, bug, spike and task only. **Reopening takes these back**; closing again pays again.
  - *Start sprint:* planning on time, when started on or before its planned start date.
  - *Complete sprint:* QA pass for each closed ticket that was never moved out of Done (from the activity log); sprint on time, zero spillover, and the two ticks in the dialog: **Sprint goal achieved** (only when the sprint has a goal) and **Sprint retrospective completed**. Saved on the sprint as `goalAchieved` and `retroDone`.
  - *Blocker resolved:* tickets can be **marked blocked** with a reason by anyone (notifies the assignee and followers; red badge on board cards; recorded in History). Resolving it within the SLA (default 24 hours) earns credits, unless the resolver raised it.
  - *Complete project* (Settings → Delivery, Managers only, closes the project): within the deadline, before the deadline (extra), and all milestones achieved (every release marked released by its target date). Releases are marked released on their page (whoever runs the project).
- **Never paid twice:** each award has a unique `sourceKey` (e.g. `close:<taskId>:story_point`); awards are upserts, so retries and double clicks change nothing.
- **Where it shows:** `/credits` (your points this month and all time, latest credits, leaderboard by this month, last month or all time and by project, with 🥇🥈🥉 for the top three; the rules table), and a points badge on every profile.

---

## 9. Configuration

Every variable is documented in `.env.example`, and the Vercel values are in `docs/deployment.md`.

| Variable | Needed for |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | Always |
| `AUTHX_LOGIN_URL`, `AUTHX_PROJECT_CODE` | AuthX sign-in, and the role prefix (default `AAP-SPM`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_MAIL`, `SMTP_PASSWORD`, `EMAIL_FROM` | Email |
| `TEAMS_WEBHOOK_SECRET`, `APP_URL` | Teams posts, and links in messages |
| `APP_TIME_ZONE` | "Today", due dates and sprint days (default `Asia/Kolkata`) |
| `CRON_SECRET` | Protects the daily reminders job (optional for now) |
| `MONGODB_DNS_SERVERS`, `NEXT_TEST_WASM_DIR` | Local Windows workarounds only |

---

## 10. Scripts and commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Next.js, with webpack |
| `npm run typecheck`, `npm run lint` | `tsc --noEmit`, `eslint` |
| `node --env-file=.env.local scripts/import-authx-users.mts <export.json>` | **Deletes all `users`**, inserts an AuthX export, and indexes `EmpId`. Roles added by hand in PMP.users are lost unless AuthX has them too. Access set on the Access page is kept (it lives in `access`). |
| `node --env-file=.env.local --experimental-strip-types scripts/grant-admin.mts <EmpId>` | Makes someone a Cadence Admin (the first Admin, or if every Admin left). Records it in `accessHistory`. |
| `npm run db:indexes` | Creates every index in `src/lib/db/indexes.ts` and lists any that fail |
| `npm run migrate:task-keys` | One-off migration to `P<n>-<serial>` keys (already applied) |
| `npm run seed:release` | Demo release and sprint data |

Code style: Prettier with `--single-quote --print-width 120`.

---

## 11. Accessibility

The target is WCAG 2.2 AA. What's in place:
- **Keyboard alternatives:** the ⋯ Move menu instead of dragging on the backlog; a sprint dropdown on the ticket; arrow keys in charts and search.
- **Live regions** for move results and search status.
- **Native dialogs** with labelled titles.
- **Focus handling:** focus moves into the side panel, and returns to the toggle when a dropdown closes with Escape.
- **Hidden content:** a closed sidebar section is `inert`; collapsed labels keep a `title` tooltip.
- **Data tables** behind every chart.
- **Reduced motion:** the panel's slide-in is `motion-safe`.

A full audit has not been done.

---

## 12. Feature status

| Area | Status |
|---|---|
| Sign-in (email mode), sessions, roles from AuthX codes | Built. Email mode is live on Vercel for now. |
| AuthX sign-in | Built, not switched on |
| Projects, releases, sprints, backlog, board, tickets | Built |
| Start and complete sprint, next sprint, In Review block | Built |
| Ticket side panel on the board | Built (board only) |
| Search (quick-find) | Built; a full search page is deferred |
| Reports (burndown, velocity) and role dashboards | Built |
| Notifications (in-app, email, daily reminders) | Built |
| Approvals, planning poker, Teams posts | Built |
| Attachments, avatars, profiles | Built |
| Credit points: rules, leaderboard, blocked flag, project deadline and completion, mark release released | Built (2026-12-17) |
| Calendar page (due dates, sprints, releases, deadlines, leave with due-date warnings) | Built (2026-12-17); an Outlook/Teams feed is a later step |
| User admin, departments and teams, audit log screen, status editor, restricted transitions, project closure approval | Not built |
| Time logs, CSV export, risks, budgets, allocation | Not built |

---

## 13. Known gaps and risks

### Fixed on 2026-12-17

| Gap | Fix |
|---|---|
| Changes and their audit rows were separate writes; design.md §5 said "same transaction" | `inTransaction()` (`src/lib/db/transaction.ts`) now wraps every change with its activity row: ticket status, fields, comments, sub-tasks, create project and work item, backlog moves, start, complete and create sprint, create release, approvals, planning poker estimates, Scrum Masters and workflow settings. Complete sprint closes the sprint, creates the next one, moves unfinished work and writes every audit row in one transaction, retried if two people number a sprint at once. |
| `/api/cron/reminders` had no secret check | When `CRON_SECRET` is set, it requires Vercel's bearer header (constant-time comparison). Optional for now (see below). |
| No `sessions` TTL index and no `tasks` indexes; the live database had only `_id` indexes | 21 indexes are defined in `src/lib/db/indexes.ts`, created at server start and by `npm run db:indexes`. Applied to the live database: 21 created, 0 failed. |
| Burndown used current story points | Story points are now replayed from the activity log (§8.5). |
| Legacy collections in `PMP` | Already gone when checked; nothing to clean up. |
| `README.md` was the create-next-app template | Replaced with setup steps, commands and links to these docs. |

### Accepted or deferred

| # | Gap | Effect | Status |
|---|---|---|---|
| 2 | AuthX token signatures are **never verified** (AuthX doesn't share its key) | Anyone who knows the token format could sign in as any active employee, on any deployment | Keep the site internal. Fix by having AuthX offer a token-check endpoint or a public key (RS256). |
| 3 | The user import **replaces all users** | Hand-added roles in `PMP.users` are lost on re-import | **Deferred to the AuthX switch.** Until then, add roles in AuthX as well as in `PMP.users`. |
| 4 | No automated tests | Regressions are caught only by typecheck, lint, build and manual checks | **By decision** (2026-12-17). |
| 5 | Attachments are limited to **4 MB** (Vercel's body limit) | Large files can't be attached | **Accepted** (2026-12-17). Lifting it needs direct uploads to object storage. |
| 6 | Attachment uploads aren't transactional | A failure right after an upload could leave a file without its audit row | **Accepted:** GridFS can't join a transaction. |
| 7 | **Polling** (bell 45 s, board and backlog 30 s, poker 2 s) | Uses Vercel function time; fine at current size | **Accepted.** Server-sent events later if needed. |
| 8 | **Open reminders job** while `CRON_SECRET` is unset in production | Anyone with the URL can trigger a run; deduplication means nothing is sent twice, but each run checks every user | **Deferred** (2026-12-17): set `CRON_SECRET` on Vercel later to close it. |
