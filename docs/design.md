# Cadence by AAPMOR — Design Document

| | |
|---|---|
| **Status** | Draft for team review. Phases 2, 3 and 5 are largely built, and parts of 6 and 7 (see §9) |
| **Date** | 2026-12-08 · **updated 2026-12-17** to match the app as built |
| **Stack** | Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · MongoDB (db `PMP`) · sign-in through the company AuthX directory with server-side sessions (§6) |

> **How to read this document.** The original design is kept. Where the app now works differently, the text says **As built** and gives the reason. Decisions that are still open are in §12.
| **Scale** | 50–200 employees · fewer than 10 active projects · IT and non-IT departments |

---

## 1. Goal and guiding principle

This is an internal project and task management platform for every department at AAPMOR, not just engineering.

**We take ideas from Jira, but we don't copy it.** Jira's flexibility (permission schemes, custom field engines, JQL, screen configurations, plugins) is built for organizations far larger than ours. At 50–200 people and fewer than 10 projects, that flexibility mostly turns into setup work and confusion. We build what we need and keep the data model open enough to grow later.

### Core rules (from the requirements)

1. **Everyone can see every project.** Visibility is open by default.
2. **Employees can change only the tasks assigned to them.** Broader edit rights come from role. Two changes are open to everyone on any task: moving it between the backlog and a sprint, and setting its assignee (§2.2).
3. **It works for IT and non-IT teams alike.** An HR onboarding checklist and a software sprint use the same product.
4. **Free/open-source first.** We prefer free tools and libraries over paid services (see §11).

### Explicitly out of scope for v1

- Custom field builder, query language (JQL-like), per-project permission schemes
- Plugin/marketplace system
- Deep issue hierarchies. v1 has work items (**Story, Spike, Bug, Task**) → **Sub-task**, plus an optional **Epic** grouping.
- Time-tracking invoicing, resource capacity planning, Gantt charts (candidates for later)
- Self-signup. Accounts are created by admins.

---

## 2. Roles (RBAC)

There are four roles. **There is no separate Super Admin: Manager is the top role** and holds full platform control, including approvals. **Each user has exactly one platform role.** The question is *where* a role's powers apply:

| Role | Purpose | Scope of powers |
|---|---|---|
| **Manager** | Full control of the platform: users, projects, approvals | Everywhere |
| **Scrum Master** | Runs the projects a Manager assigns them: releases, sprints, closing work, planning poker; full access to tasks | Releases, sprints, Done, planning poker and the Teams channel: **only projects that list them as Scrum Master** (`projects.scrumMasterIds`, set by a Manager in project settings). Tasks: **every project** |
| **Team Lead** | Coordinates a team; reviews tasks; can move any task between backlog and sprint | **Only their team's tasks, inside projects their team belongs to** (moving tasks between backlog and sprint: any task) |
| **Employee** | Does the assigned work; can move any task between backlog and sprint | **Only tasks assigned to them** (moving tasks between backlog and sprint: any task) |

> **Decided (Q11):** only Managers create projects. A Manager picks each project's Scrum Masters on its **Settings** tab, from people who hold the Scrum Master role (`AAP-SPM-SM`). Project rights then apply only there, so one Scrum Master can't run another department's project. Task permissions are not limited: a Scrum Master has full task access in every project. Seeing another person's activity stays role-wide.

> **As built:** `runsProject(user, project)` in `src/lib/auth/permissions.ts` is true for a Manager, or for a Scrum Master listed in `projects.scrumMasterIds` who still holds the role. `canManageReleases`, `canMoveToDone`, `canRunPoker` and `canManageTeamsChannel` all go through it. Losing `AAP-SPM-SM` in AuthX removes the rights at once, even while the id is still listed. Changes to the list are recorded in the activity log (`project.scrum_masters_changed`). A project with no Scrum Master is run by Managers only.
>
> **Roles come from AuthX access codes:** `AAP-SPM-ADMIN` and `AAP-SPM-MGR` → Manager, `AAP-SPM-SM` → Scrum Master, `AAP-SPM-LEAD` → Team Lead, `AAP-SPM-USER` → Employee. The prefix is `AUTHX_PROJECT_CODE` (default `AAP-SPM`). A user with several codes gets the highest role, and a user with none can't sign in (`src/lib/authx/roles.ts`).
>
> **Access page (2026-12-21):** Admins now manage access in Cadence itself (`/access`). What they set is stored in Cadence (`access` collection) and overrides the AuthX code; people Cadence has no record for still get their role from the AuthX code. AuthX still decides who exists and is employed. Managers give, change and remove access; *Admin* is a Manager who can also give or remove Admin access.

**Safeguards, since Manager is the only top role:**
- The system refuses to demote or deactivate the **last active Manager**, so nobody can lock the organization out.
- Every role change, user deactivation and approval goes to the audit log (§5), so the Managers' own actions stay traceable.
- Keep **at least two Managers** active, so one absence doesn't block approvals or user admin.

### 2.1 Permission matrix

✅ = allowed · ◐ = allowed only within their scope (see table above) · — = not allowed · **¹** = as built, see the notes under the table

| Action | Manager | Scrum Master | Team Lead | Employee |
|---|:-:|:-:|:-:|:-:|
| **Platform** | | | | |
| Create / deactivate users, assign roles | ✅ | — | — | — |
| Manage departments & teams | ✅ | — | — | — |
| View audit log | ✅ | — | — | — |
| **Projects** | | | | |
| View all projects, boards, tasks | ✅ | ✅ | ✅ | ✅ |
| Create project | ✅ | — | — | — |
| Edit project settings, workflow, members | ✅ | ◐ | — | — |
| Choose a project's Scrum Masters | ✅ | — | — | — |
| Archive project | ✅ | — | — | — |
| Approve project closure | ✅ | — | — | — |
| **Sprints** (Scrum projects) | | | | |
| Create / start / close sprint | ✅ | ◐ | — | — |
| Move tasks between backlog and sprint | ✅ | ✅ | ✅ | ✅ |
| Run a planning poker session (§7.6) | ✅ | ◐ | — | — |
| Vote in planning poker | invited | invited | invited | invited |
| **Tasks** | | | | |
| Create task | ✅ | ✅ | ◐ | ◐ *(Q2)* |
| Assign / reassign task (to self or anyone) | ✅ | ✅ | ✅ ¹ | ✅ ¹ |
| Edit *any* field of any task | ✅ | ✅ | ◐ | — |
| Edit own assigned task (allowed fields, §2.2) | ✅ | ✅ | ✅ | ✅ |
| Move a story, bug, spike or task to a **Done** status | ✅ | ◐ | — ¹ | — ¹ |
| Move own **sub-task** to Done | ✅ | ✅ | ✅ | ✅ |
| Move a story, bug, spike, task or epic **out of Done** (reopen) | ✅ | ◐ | — | — |
| Move own **sub-task** out of Done | ✅ | ✅ | ✅ | ✅ |
| Approve or reject a task in an approval step (§4.2) | ✅ | ◐ | — | — |
| Comment on any task (with @mentions) | ✅ | ✅ | ✅ | ✅ *(Q3)* |
| Add an attachment to a task they can see | ✅ | ✅ | ✅ | ✅ |
| Delete an attachment | any | any | own uploads | own uploads |
| Delete task | ✅ | ✅ | — | — |
| **People** | | | | |
| See another person's activity log and progress (§7.5) | ✅ | ✅ | — | — |
| See their own activity log and progress | ✅ | ✅ | ✅ | ✅ |
| **Reports** | | | | |
| View project reports (burndown, velocity) | ✅ | ✅ | ✅ | ✅ |
| Dashboard (§7.4) | Manager view | Scrum Master view | personal view | personal view |

**Notes on ¹ (as built):**
- **Assign / reassign:** opened to everyone so people can pick up and hand over work without waiting for a Scrum Master. Anyone can therefore also take a ticket off someone else. The previous assignee is notified and History records the change. Whether to narrow this is Q12.
- **Done:** closing work is a gate for Managers and the project's Scrum Masters. Team Leads and Employees move items up to *In Review*, and a Scrum Master of that project closes them. Team Leads can't close work (Q13, decided with Q11). **Reopening follows the same rule:** once a story, bug, spike, task or epic is in a Done status, only a Manager or the project's Scrum Master can move it back out (`canReopen`; status menu, board and server). Team Leads and Employees comment instead. Sub-tasks stay with their assignee, both ways. Finishing the last sub-task sends the "ready to close" notification (§7.1).

### 2.2 What "modify my assigned task" means

The assignee can change every editable field of their task: summary, type, priority, story points, epic, labels, description, acceptance criteria and **due date**, plus comments, attachments and their own sub-tasks.

The assignee **cannot**: move a story, bug, spike or task to Done (§2.1), change the project, or make approval decisions.

> **Decided (Q10):** assignees keep the right to change **due date** and **priority**. The person doing the work knows best when it will land, and History records every change, so a Scrum Master can see and correct it.

**Exceptions, for every role:**
- Anyone can move **any** task between the backlog and a sprint, whether or not it is assigned to them. The audit log records who moved it. *(Open question Q5.)*
- **As built:** anyone can set the **assignee** of any task, to themselves (the *Assign to me* button) or to another active user. This is the only field opened to everyone. *(Q12.)*

### 2.3 How permissions are enforced

- **One authorization function** decides everything: `can(user, action, resource) → boolean` in `src/lib/auth/permissions.ts`. It is the single source of truth, and every server action and route handler calls it. (No automated tests: by decision, 2026-12-17.)
- **Hidden in the UI isn't the same as forbidden.** The UI hides controls the user can't use, but the server always checks again.
- **`proxy.ts`** (Next 16's replacement for `middleware.ts`) only does a fast, optimistic check: is there a session cookie at all? If not, it redirects to `/login`. Real checks happen on the server close to the data (a small data access layer), because per the Next docs Proxy should not rely on shared modules or database calls.
- A denied action calls Next's `forbidden()` and shows a 403 page. A missing session calls `unauthorized()`.
- **Field-level checks for assignees:** the update handler compares the incoming fields with the fields that role/relationship may edit, and rejects the whole request if any field is outside that list. It does not silently drop fields.

> **As built:** instead of one `can(user, action, resource)`, `src/lib/auth/permissions.ts` has one small function per action: `canEditTask`, `canAssignTask`, `canMoveToDone`, `canManageReleases`, `canCreateProject`, `canDeleteAttachment`, `canViewPersonActivity`, `canRunPoker` and others. They stay the single source of truth. The server action checks them again even when the UI already hides the control. For example, the board refuses to drop a card into a Done column, and the server refuses the move as well. The project-scoped ones take the project (`{ scrumMasterIds }`) and go through `runsProject` (§2); pages get it from their loaded data, actions from `getProjectRoles(projectCode)` (`src/lib/services/project-roles.ts`).

---

## 3. Organization structure

```
Department (e.g. Engineering, HR, Finance, Marketing)
  └── Team (e.g. Frontend, Recruitment)   ← led by a Team Lead
        └── Users
Project  ── has members (users) and participating teams
         ── has one or more Scrum Masters (if Scrum template)
```

- A user belongs to **one department** and **zero or more teams**.
- Projects can span departments, for example an event run by Marketing and Finance together.

---

## 4. Supporting IT and non-IT work

### 4.1 Project templates

The project type is chosen when the project is created. It sets defaults only and doesn't lock the project in.

| Template | Who it's for | What you get |
|---|---|---|
| **Scrum** | Software / IT teams | Backlog, sprints, story points, sprint board, burndown |
| **Kanban** | Support, ops, design, marketing | Continuous board, optional WIP limits, no sprints |
| **Simple list** | HR, finance, admin, one-off initiatives | Task list with due dates and owners; board view optional; no estimation |

### 4.2 Workflows (kept deliberately simple)

- Each project has an **ordered list of statuses** (for example To Do → In Progress → In Review → Done).
- **Every status maps to one of three categories: `todo`, `in_progress`, `done`.** Reports and "My Work" use the categories, so dashboards work the same way across projects with different status names.
- **Transitions:** by default any status can move to any other. A Scrum Master can optionally restrict transitions.
- **Approval step (optional, per status):** a status can be flagged *requires approval*, for example "Awaiting Manager Approval". A task in that status can only move forward when a Manager approves it. Rejection sends it back with a required comment. This is where the "Manager: approve" role applies, and it covers non-IT needs such as budget sign-off or policy review.
  - **As built:** whoever runs the project marks statuses in **Settings → Workflow and approvals** (not the first status, where new tickets start, and not Done statuses). Moving a ticket into a marked status records a pending `approval` and notifies the project's approvers: every Manager plus its Scrum Masters (`approversOf`). While it waits, its status can't be changed (status menu, board drag and server). An approver opens the ticket and chooses **Approve**, with an optional note, which moves it to the next status. If that one requires approval too, a new step starts. Or they choose **Reject**, with a required comment, which sends it back to the status it came from. The note or reason is posted as a comment; History, the activity log and the reports record the move; the reporter, assignee, watchers and requester are notified (rejections are also emailed). **The person who sent a ticket for approval can't decide it themselves.** Tickets that were already in a status when it got marked wait too. The **Approvals** inbox (`/approvals`, in the sidebar with a count) lists what waits in the projects the user approves for. Rules: `src/lib/tasks/approval.ts`; actions: `src/lib/services/approvals.ts`.
- **Closing work (as built):** only Managers and Scrum Masters can move a story, bug, spike or task into a `done`-category status (§2.1). Tasks already in Done before this rule stay there.

---

## 5. Data model (MongoDB)

Collection names are plural and camelCase. All documents have `createdAt` and `updatedAt`. IDs are `ObjectId`.

### `users`
```ts
{ _id, name, email (unique, lowercase), passwordHash,
  role: 'manager' | 'scrum_master' | 'team_lead' | 'employee',
  departmentId, teamIds: ObjectId[],
  status: 'active' | 'deactivated',
  mustChangePassword: boolean, lastLoginAt }
```
Index: `{ email: 1 }` unique.

### `sessions`
```ts
{ _id, userId, tokenHash, expiresAt, userAgent, ip, createdAt }
```
Index: `{ tokenHash: 1 }` unique; `{ expiresAt: 1 }` **TTL index** so Mongo deletes expired sessions.

### `departments` / `teams`
```ts
departments: { _id, name (unique) }
teams:       { _id, name, departmentId, leadUserId }
```

### `projects`
```ts
{ _id, projectCode: 'CPM' (unique, 2–6 uppercase chars), projectNumber: 1 (unique; used in task keys),
  name, description,
  template: 'scrum' | 'kanban' | 'simple',
  statuses: [{ id, name, category: 'todo'|'in_progress'|'done', order, requiresApproval: boolean }],
  transitions: null | [{ from, to }],   // null = any → any
  memberIds: ObjectId[], teamIds: ObjectId[], scrumMasterIds: ObjectId[],
  taskCounter: number,                  // next task number, incremented atomically
  status: 'active' | 'archived' | 'closure_requested' | 'closed' }
```

### `releases`
```ts
{ _id, projectId, number: 1 (R1; unique per project), name, description, startDate?, targetDate?,
  state: 'planned' | 'active' | 'released' }
```

### `sprints`
```ts
{ _id, projectId, releaseId, number: 1 (S1; unique per release), name, goal, startDate, endDate,
  state: 'planned' | 'active' | 'closed',
  startedAt?, committedPoints?,      // set by "Start sprint" (velocity's "committed")
  completedAt?, completedPoints? }   // set by "Complete sprint" (velocity's "completed")
```
Rules:
- At most one `active` sprint per project.
- Sprint and due dates are stored as midnight UTC of the calendar day. "Today" is computed in the company time zone `APP_TIME_ZONE` (default `Asia/Kolkata`).
- **Complete sprint (as built):** done items stay in the closed sprint. Unfinished items, with their sub-tasks, move to a chosen planned sprint or to the backlog. Completing is blocked while any item is "In review". The dialog can also **create the next sprint**: same release, name counted up ("R1 Sprint 1" → "R1 Sprint 2"), same length, starting today, state *planned*. A sprint never closes by itself when its end date passes. It stays active, shows "Overdue by N days", and its Scrum Masters get daily reminders (§7.1).

### How releases, epics, sprints and work items relate (decided)
```
Project
 └── Release (R1, R2 …)
      ├── many Epics          ← an epic can span releases (epic.releaseIds)
      └── Sprints (S1, S2 …)  ← each sprint belongs to exactly one release
Epic ── groups many work items (Story, Spike, Bug, Task) via workItem.epicId
Work item ── in one release (or none) and one sprint (or backlog); Sub-tasks follow their parent
```
- **Release contains many epics.** An epic that isn't finished can carry over into the next release, so an epic holds `releaseIds: ObjectId[]`.
- **A work item can be planned for a release before it's in a sprint.**
- **Release and sprint numbers count up per project and per release.** They are shown on the task, not in its key.

### `tasks`
```ts
{ _id, projectId, taskCode: 'P1-0012' (unique; see Task keys), seq: 12,
  type: 'story' | 'spike' | 'bug' | 'task' | 'subtask' | 'epic', parentId?, epicId?,
  title, description, checklist: [{ text, done }],
  statusId, assigneeId?, reporterId, teamId?,
  priority: 'low' | 'medium' | 'high' | 'urgent',
  dueDate?, releaseId?, sprintId?, storyPoints?, labels: string[],
  releaseIds?: ObjectId[] (epics only),
  acceptanceCriteria?,
  watcherIds?: PersonId[],   // as built: who gets updates (reporter, assignee, commenters)
  approval?: { state: 'pending' | 'approved' | 'rejected', statusId, requestedBy, requestedAt, returnStatusId, decidedBy, decidedAt, comment },
  order: number }   // board/backlog ordering
```
**As built:**
- `assigneeId`, `reporterId` and `watcherIds` hold AuthX employee IDs (`PersonId`), not `ObjectId`s, because users come from AuthX (§6).
- `dueDate` can be set on the create form and edited on the task page.
- `approval` holds the latest approval step for the ticket (§4.2). `checklist` isn't used yet.
Indexes: `{ key: 1 }` unique; `{ projectId: 1, statusId: 1, order: 1 }`; `{ assigneeId: 1, statusId: 1 }` (My Work); `{ sprintId: 1 }`.

**Task keys** are `P<project number>-<serial>`, for example `P1-0012`.

- **Serial number:** one counter per project, shared by every type (story, spike, bug, task, sub-task, epic). It is padded to 4 digits.
- **Never changes:** a key stays the same for the life of the task. Moving the task to another sprint or release doesn't affect it, so links, bookmarks and references in chat stay valid.
- **Never collides:** the serial comes from `findOneAndUpdate({ _id: projectId }, { $inc: { taskCounter: 1 } })`. That operation is atomic, so two people creating tasks at the same moment never get the same number.
- **Field names match the old collections:** the earlier build left unique indexes on `projectCode` and `taskCode` in these same collections, so the new documents use those field names.

### `comments`
```ts
{ _id, taskId, authorId, body, editedAt? }
```

### `activity` (audit log; append-only)
```ts
{ _id, actorId, action: 'task.status_changed' | 'task.approved' | 'task.rejected' | 'project.scrum_masters_changed' | 'project.workflow_changed' | ...,
  entityType, entityId, projectId?, before?, after?, at }
```
Every write goes through the same service layer, and that layer writes an `activity` row **in the same transaction** as the change (`inTransaction` in `src/lib/db/transaction.ts`; MongoDB transactions need a replica set, which Atlas has). Notifications, emails and Teams posts are sent after the transaction commits. Attachments are the exception: GridFS files can't join a transaction, so their audit row is written just after the upload. The audit log also feeds the task history tab.

### `notifications` (as built)
```ts
{ _id, recipientId, actorId | null, type, projectId | null, taskId | null,
  subject, detail, excerpt, href,   // what the row says and where it links
  dedupeKey?,                       // reminders: one per day, e.g. "overdue:<taskId>:2026-12-16"
  readAt | null, createdAt }
```
`type` is one of: `mention`, `commented`, `assigned`, `unassigned`, `status_changed`, `approval_needed`, `approved`, `rejected`, `ready_to_close`, `sprint_started`, `sprint_completed`, `due_soon`, `overdue`, `sprint_ending`, `sprint_overdue`, `poker_started`.

Indexes:
- `{ recipientId: 1, readAt: 1, createdAt: -1 }`
- a unique partial index on `dedupeKey`
- a **TTL index on `readAt`**, which deletes read notifications after 90 days

### `teams_channels` (as built)

One per project that posts to Microsoft Teams (§7.8): `projectId` (unique), `webhook` (AES-256-GCM encrypted with `TEAMS_WEBHOOK_SECRET`; never sent to the browser), `webhookHost`, `enabled`, `events`, `includeSubtasks`, `connectedBy/At`, `updatedBy/At`, and `lastPost` (time, ok, message) for the Settings tab.

### `poker_sessions` (as built)
```ts
{ _id, projectId, name, facilitatorId, participantIds: PersonId[],
  items: [{ taskId, state: 'pending'|'voting'|'revealed'|'estimated'|'skipped',
            round, votes: [{ personId, value }], finalPoints | null, votingStartedAt | null }],
  currentIndex, state: 'active' | 'ended',
  version,          // +1 on every change; open pages compare it, and writes check it (optimistic concurrency)
  createdAt, updatedAt, endedAt | null }
```
Index: `{ projectId: 1, state: 1, createdAt: -1 }`.

### Files (as built)
- **Task attachments** are stored in MongoDB **GridFS**, in the `attachments` bucket, not in outside object storage. That's simple at our scale and keeps backups in one place; revisit if storage grows.
  - Limits (`src/lib/attachments/rules.ts`): **4 MB per file, 10 files per task**. 4 MB keeps uploads under Vercel’s 4.5 MB request limit.
  - Allowed types: images, PDF, text, CSV, JSON, ZIP and Office documents. SVG and HTML are refused because they can run script.
  - Deleting is permanent (there's no trash). History records who removed which file.
- **Profile pictures** are stored in the GridFS `avatars` bucket.

### Later phases
`timeLogs`, risks and issues, project budgets, resource allocation (see §9).

---

## 6. Authentication and sessions

> **As built:** the app doesn't create users or store passwords. People sign in through the company **AuthX** directory, and the users in `users` are imported from AuthX and treated as read-only. Each person's role comes from their AuthX access codes (§2). Each request checks AuthX again, so removing someone's access in AuthX ends their access straight away. Sessions keep the design below: a random token, only its SHA-256 hash stored, and an HttpOnly cookie. Two security items must be fixed before external users get access (Q14):
> - `src/lib/authx/token.ts` never checks the token signature (decision 2026-12-20: AuthX doesn't share its signing key, so `AUTHX_JWT_SECRET` was removed). A forged token for an active employee would be accepted.
> - Sign-in by email alone is available outside production.
>
> The rest of this section describes the original password-based plan.

- **No self-signup.** A Manager creates each account with a temporary password, and `mustChangePassword` forces a change at first login.
- **Seed users:** `npm run seed` creates the first Manager from `SEED_ADMIN_*` plus four demo users (Scrum Master, Team Lead, two Employees). It **skips any email that already exists and never overwrites a user**. Demo users get random temporary passwords, written only to the git-ignored `.seed-credentials.local`. The seed also creates the auth indexes. Remove `SEED_ADMIN_PASSWORD` from `.env.local` afterwards.
- **Passwords:** hashed with bcrypt (cost ≥ 12) or argon2id. Minimum 12 characters.
- **Sessions:** at login the server generates a random 32-byte token and stores only its SHA-256 hash in `sessions`. The raw token goes in a cookie marked `HttpOnly; Secure; SameSite=Lax; Path=/`. Lifetime is `SESSION_TTL_HOURS` (default 12).
- **Logout** deletes the session row. **Deactivating a user** deletes all of that user's sessions, so access ends immediately.
- **Brute-force protection:** limit login attempts per email and per IP (for example 5 failures, then a 15-minute lockout). Attempts are tracked in Mongo with a TTL.
- **Role changes take effect on the next request**, because the role is read from `users`, not cached in the cookie.

---

## 7. Screens

| Screen | Who | Purpose |
|---|---|---|
| Login / Change password | All | |
| **My Work** (home) | All | Every task assigned to me, across projects, grouped by due date |
| Projects | All | List with status, progress, template |
| Project board | All (edit per matrix) | Kanban/sprint board; drag-and-drop where permitted |
| Backlog & sprints | All view; SM edits | Scrum projects only |
| Task detail | All view; edit per §2.2 | Fields, checklist, comments, history, approval panel |
| Approvals inbox | Manager, Scrum Master | Tasks waiting for my approval; project closure requests |
| Reports | All | Per project: progress by category, overdue tasks, sprint burndown. Platform: workload by person/team |
| Admin → Users, Departments & Teams | Manager | |
| Admin → Audit log | Manager | Filter by user, project, action |

**As built**, the screens are:

| Screen | Route | Who | Notes |
|---|---|---|---|
| Dashboard (home) | `/` | All | Different for each role (§7.4) |
| Backlog (all projects) | `/backlog` | All | Every project's sprints and backlog on one page |
| Projects | `/projects` | All | "All projects" at the end of the sidebar's Projects section |
| Project → Releases / Backlog / Reports / Planning poker | `/projects/[code]`, `/backlog`, `/reports`, `/poker` | All (actions per §2.1) | Project tabs |
| Sprint board | `/projects/[code]/board` | All | Drag-and-drop; "days left" chip next to the sprint name |
| Task detail | `/tasks/[code]` | All (edit per §2.2) | Fields, due date, sprint (a dropdown: Backlog or an open sprint, sub-tasks move along; the keyboard and touch alternative to dragging on the Backlog), *Assign to me*, sub-tasks, attachments, comments with @mentions, history |
| Person profile | `/people/[id]` | All (activity per §2.1) | Tickets by status, 30-day progress, activity log (§7.5) |
| Notifications | `/notifications` | All | Full list; the bell in the header shows the latest (§7.1) |
| Approvals | `/approvals` | Managers, Scrum Masters | Tickets waiting for approval in the projects they approve for; Approve / Reject on the ticket (§4.2) |
| Project settings | `/projects/[code]/settings` | All view; Managers and the project's Scrum Masters edit | Scrum Masters (Managers only), approval steps, Teams channel |
| Planning poker session | `/projects/[code]/poker/[id]` | All watch; invited people vote | §7.6 |
| Not built yet | — | — | Admin screens, audit log screen, editing statuses (add, rename, reorder) |

Accessibility target: **WCAG 2.2 AA**. Board drag-and-drop must also work from the keyboard, for example a "Move to…" menu on each card.

### 7.1 Notifications (as built)

These are notifications **inside the app**, to one person each. Posts to a project's Teams channel are separate (§7.8); the important ones are also emailed (§7.9). Notifications are never sent to the person who caused them or to users without app access. If creating one fails, the action that triggered it still succeeds.

| Event | Who gets it |
|---|---|
| @mentioned in a comment | The people mentioned |
| New comment | Reporter, assignee and watchers (skipping anyone already notified by a mention) |
| Assigned / unassigned | The new and the previous assignee |
| Status changed | Reporter, assignee and watchers |
| Approval needed (status flagged *requires approval*) | Every active Manager and the project's Scrum Masters |
| Approved / rejected | Reporter, assignee, watchers and the person who sent it for approval (rejections are also emailed) |
| Ready to close (last sub-task done) | The project's Scrum Masters, or every Manager if it has none |
| Sprint started / completed | Everyone with work in the sprint ("5 done · 2 moved to Sprint 2") |
| Due tomorrow / due today / overdue | The assignee, once a day |
| Sprint ends today / sprint overdue | The project's Scrum Masters (or Managers), once a day |
| Planning poker started | The invited voters |

- **Watching:** commenting on a task, being assigned to it, or creating it subscribes you to its updates (`watcherIds`).
- **Reminders:** due-date and sprint reminders are created by the daily job (§7.9) and when the person opens the app. They're throttled to once every 15 minutes per person and deduplicated per day by `dedupeKey`.
- **UI:** a bell with an unread count checks every 45 seconds. The panel lists recent notifications; each row shows an icon badge for the event type, the person, the task, a short note (e.g. "→ Done") and up to 3 lines of the comment, with relative time ("5m"). There's also "Mark all as read". Read notifications are deleted after 90 days.

### 7.2 Comments and @mentions (as built)

Typing `@` suggests yourself, the reporter and the assignee. Typing more filters by name or employee ID and adds matches from the directory (5 at most). A mention picked from the list is stored as `@[Name](EMPID)`, so it always links to the right person even when two people share a name, and it shows as a link to their profile.

### 7.3 Live updates (as built)

Board and Backlog pages (per project and across all projects) refresh every **30 seconds** while visible, but only when something changed. They compare a cheap marker made of task and sprint counts and their latest `updatedAt`. They also check straight away when you return to the tab or when a new notification arrives. They never reload while you're dragging a card, typing, or have a dialog open. Planning poker sessions check every 2 seconds instead (§7.6). Live push (server-sent events) can replace polling later if needed.

### 7.4 Dashboards (as built)

| Role | Panels |
|---|---|
| **Everyone** | Introduction; **Assigned to Me:** open tickets, highest priority first, 10 per page, with Previous / Next and page numbers (`1 … 4 5 6 … 10` when there are many). Changing pages keeps the scroll position. My activity |
| **Team Lead, Employee** | My progress (last 30 days): items and points started and completed, shown as a running-total line chart |
| **Scrum Master** | **Sprint health:** one active sprint at a time, picked from a dropdown. It shows days left, % done, committed points, points added after the start, and the burndown. **Team load in sprint:** done and open points per person, with Unassigned last. **Ready to close:** items whose sub-tasks are all done, longest-waiting first. Covers only the projects where they're Scrum Master; with none, it says to ask a Manager. |
| **Manager** | **Portfolio overview:** per project, the active sprint, % done against the expected pace, open and overdue items, velocity, and a health dot with its reason. **Release timeline**, **Overdue and at risk** (due within 3 days), **Workload by person** (with an overloaded flag and a "no open tickets" list), **Throughput trend** (30 days), **Approvals waiting on me**. **Risks and issues**, **Budget burn** and **Resource allocation and bench** show "not set up yet" until those modules exist (§9). |

### 7.5 Person profile (as built)

- **Tickets by status:** visible to everyone. Items and points per status, with statuses of the same name merged across projects. Below it, the open assigned work.
- **Progress (last 30 days)** and the **activity log** are visible only to the person themselves, Managers and Scrum Masters. The activity log is grouped by day and shows what changed, for example "In Progress → In Review" or "Sprint 1 → Backlog". It shows 30 entries, with "Show older activity" loading up to 300.
- **How progress is counted:** a ticket counts as *completed* on the day it last moved to Done (by anyone, since closing is a Scrum Master's step), and only if it's still Done. *Started* means its first move into an in-progress status.

### 7.6 Planning poker (as built)

1. **Start** (a Manager or the project's Scrum Master, on the project's *Planning poker* tab): choose items (open stories, bugs, spikes and tasks from the active sprint, planned sprints and the backlog, with unestimated ones pre-ticked) and voters (project members and assignees pre-ticked; the facilitator always votes). Invited voters are notified.
2. **Vote:** cards **1 2 3 5 8 13 21 ? ☕**. Each round lasts **2 minutes** (`POKER_VOTE_SECONDS`). Until the reveal, the server sends only *who* has voted, never the values, so votes can't be seen in the browser either.
3. **Reveal:** by the facilitator, or automatically when the time is up (if anyone voted). The page shows the average, most common vote, range and suggested value (the card nearest the average). It also warns when votes are three or more cards apart.
4. **Decide:** *Accept* writes the story points to the task, recorded in its History, and opens the next item. The facilitator can also *Vote again*, *Skip*, or jump to any item.
5. **End:** when every item is estimated or skipped, the session ends by itself and everyone returns to the session list with a summary. *End session* ends it early.

**Deferred (2026-12-17):** a queue of items waiting for estimates on the Scrum Master dashboard, and an *Estimate* button on the release and backlog pages that opens the start form with those items ticked. For now, sessions start from the *Planning poker* tab only.

Concurrent votes are safe: each change checks `version` and retries. Pages check for changes every 2 seconds.

### 7.7 Sprints and reports (as built)

- **Board:** a chip shows the sprint's time left: grey, amber in the last 3 days, red when overdue.
- **Reports tab:** shows the **current** sprint (active, else the next planned one) next to the **previous completed** sprint, each with its burndown. A switcher picks any sprint. Velocity includes the active sprint as a "(so far)" bar, which isn't counted in the average.
- **Sprint dashboard layout (2026-12-17):** the sprint in focus has a header (name, Active/Planned/Completed, dates, "Day X of Y", goal) and a **health badge**: *On track* when remaining points are within 5% of the ideal line, *At risk* within 20%, *Behind* beyond that or past its end date with work left; closed sprints show *Completed* or *Unfinished*. Below it: four KPI cards (At start, Completed, Remaining, Added after start; Added turns amber when scope grew), a % done bar, the burndown (smooth actual line with a light fill, dashed ideal line, a "Today" marker and hover tooltip), and a collapsible day-by-day table with the gap to ideal. The previous sprint is a compact card linking to its own report. The same health badge is on the Scrum Master dashboard's sprint card; profile and Manager KPI tiles share the same card style. The rule lives in `src/lib/sprints/health.ts`.

### 7.8 Microsoft Teams channel posts (as built)

Each project can post its updates to one Teams channel, through a **Teams Workflows webhook** (template "Send webhook alerts to a channel"). No Microsoft 365 admin approval or Graph app is needed.

- **Settings tab** (`/projects/<code>/settings`): everyone sees whether a channel is connected; Managers and Scrum Masters (`canManageTeamsChannel`) paste the webhook URL, choose events, pause posting, send a test message or disconnect. Setup steps are on the page.
- **Events** (`src/lib/teams/events.ts`), each a tick box. On by default: ticket created, moved to Done, sprint started or completed, planning poker started. Off by default: other status changes, assignee changed, comments. Sub-task events are skipped unless "Include sub-tasks" is ticked.
- **Message:** one Adaptive Card per event: project, who did what ("Pranay Dasari moved P1-0004 to Done"), the ticket title, details (status from → to, assignee, comment excerpt) and an **Open in Cadence** button. Links use `APP_URL`, else Vercel's production domain.
- **Safety:** only Microsoft webhook hosts are accepted (`*.api.powerplatform.com`, `*.logic.azure.com`, `*.webhook.office.com`), so the server can't be pointed at other addresses. The URL is a secret (anyone with it can post), so it's encrypted at rest and never shown again.
- **Reliability:** posts run after the response (`after()` from `next/server`) with a 10-second timeout, and failures never affect the change. They are best-effort: not retried. The last result (delivered, or the error such as "workflow deleted") shows on the Settings tab.
- **Limits:** the workflow runs as the person who created it in Teams; if they leave, it stops and must be recreated. Microsoft throttles very busy workflows. Everyone in the channel sees what is posted (ticket titles, comment excerpts), so keep comment posts off if the channel includes people outside the project.

### 7.10 Credit points (as built)

People earn credit points for finishing work well; see docs/implementation.md §8.13 for the mechanics. Decided 2026-12-17:
- **Values:** suggested defaults, editable by Managers on `/credits`.
- **Team and project credits** go to the project's Scrum Masters (or the Manager when there are none), not to everyone in the sprint. Ticket credits go to the assignee.
- **Visibility:** everyone sees their points on their profile and a leaderboard (this month, last month, all time; by project).
- **Missing data was added:** a Blocked flag with an SLA, "goal achieved" and "retrospective done" ticks when completing a sprint, a project deadline and "Complete project", and "Mark released" for releases (milestones). "Within budget" waits until budgets exist.

### 7.9 Email notifications (as built)

- **What is emailed, instantly:** assigned to you, @mentioned, needs your approval, rejected, ready to close, due today or tomorrow, overdue (`EMAILED_TYPES` in `src/lib/email/notification-template.ts`). Comments, status changes, sprint and poker notices stay in the bell only. The email goes to the same people as the bell notification, so the actor never gets one about their own action.
- **Turning it off:** each person has "Email me about important notifications" on their own profile (`userSettings.emailNotifications`, on unless switched off). The footer of every email links there.
- **Daily reminders:** due-date and sprint reminders used to be created only when the person opened the app. A Vercel Cron Job (`/api/cron/reminders`, about 9:00 IST; optionally protected by `CRON_SECRET`, which Vercel sends as a bearer token; without it, extra calls send nothing twice) now creates them for everyone each morning, so the emails arrive before people open the app. Each reminder is still created once per item per day, so nothing is sent twice.
- **Sending:** SMTP via nodemailer (`src/lib/email/mailer.ts`), with the same settings names as AAPMOR's other internal apps (`SMTP_HOST`, `SMTP_PORT`, `SMTP_MAIL`, `SMTP_PASSWORD`, `EMAIL_FROM`). Currently a Gmail account. Emails go out after the response (`after()`), one connection per batch; failures are logged (subject only) and never affect the change. Best-effort: no retries or queue. Without SMTP settings nothing is sent.
- **Content:** subject `[CPM] Assigned to you: P1-0004 Title`, a one-line summary, the ticket, the comment excerpt for mentions, and an **Open in Cadence** button (links use `APP_URL`, else Vercel's production domain). Plain HTML with a text version.
- **Later:** a daily digest of other unread notifications; sending from an aapmor.com address (Microsoft 365 or a verified domain) so emails don't come from a Gmail address.

---

## 8. Application structure (proposed)

```
src/
  app/
    (auth)/login, change-password
    (app)/layout.tsx          ← loads session; renders shell
    (app)/my-work, projects/[key], projects/[key]/board|backlog|reports,
    (app)/tasks/[key], approvals, admin/...
  lib/
    db/            mongo client (singleton), collections, indexes
    auth/          session.ts, password.ts, permissions.ts (can())
    services/      projects.ts, tasks.ts, sprints.ts, users.ts  ← all writes + audit here
    validation/    zod schemas per input
  proxy.ts         optimistic "has session cookie?" redirect
scripts/
  seed.ts, ensure-indexes.ts
```

**Rule:** UI code never talks to MongoDB directly. Pages and server actions call `services/*`. Services call `can()`, validate input with zod, write the data, and record the audit row.

---

## 9. Delivery phases

| Phase | Scope | Done when | Status (2026-12-17) |
|---|---|---|---|
| **1. Foundation** | Mongo connection, indexes, seed script, login/logout/sessions, change password, user admin, departments/teams, `can()` with tests, audit log | A Manager can sign in, create users with each role, and deactivate them | **Changed:** sign-in and users come from AuthX (§6). The audit log (`activity`) is written. Not built: user admin screens, departments and teams, permission tests, audit log screen. |
| **2. Projects & tasks** | Projects (3 templates), members, tasks CRUD, task keys, assignee-only editing, comments, board, My Work | An Employee can see every project but edit only their own tasks; blocked edits get a 403 | **Largely built.** Also done: due dates, @mentions, attachments, *Assign to me*, the Done gate. Assignees can change due date and priority (Q10, decided). Done is locked both ways: only Managers and the project's Scrum Masters close or reopen stories, bugs, spikes and tasks (§2.1). Sprint dropdown on the ticket page. |
| **3. Scrum** | Backlog, sprints, story points, sprint board, close-sprint flow (move unfinished tasks) | A Scrum Master can run a full sprint | **Built,** plus: create the next sprint on completion, days-left chip, planning poker (§7.6). Per-project Scrum Masters, chosen by Managers in project settings (Q11). |
| **4. Workflows & approvals** | Custom statuses + categories, optional transitions, approval steps, approvals inbox, project closure approval | A non-IT approval flow works end to end | **Approvals built** (§4.2): approval steps per status, Approve/Reject with comment, approvals inbox. Not built: adding, renaming or reordering statuses, restricted transitions, project closure approval. |
| **5. Reports** | Project dashboard, overdue list, burndown, workload | Managers can answer "what's late and who's overloaded?" | **Built:** Reports tab (burndown, velocity), role dashboards (§7.4), person progress (§7.5). |
| **6. Notifications** | Email via SMTP (assigned, approval needed, due soon), in-app notifications | Matches `SMTP_*` in `.env.example` | **In-app done** (§7.1). **Teams channel posts done** (§7.8, Workflows webhook per project). **Email done** (§7.9, SMTP, important events only, daily reminders job). Personal Teams messages (Graph) not started; they need Microsoft 365 admin approval. |
| **7. Later** | Attachments, search, time logs, CSV export | | **Attachments done** (§5). **Search: quick-find only** (header box, Ctrl+K or `/`): tickets by key or title, projects, people; up to 8 tickets, 5 projects, 5 people. Deferred (2026-12-17): a full results page with filters (project, status, assignee, type), searching descriptions, comments and labels, a search index, and relevance ranking. Time logs and CSV export not started. |
| **8. Governance (new)** | Risks and issues register, project budgets (Fixed Bid / T&M burn), resource allocation % and bench, client change requests, document repository, client/stakeholder role | Each fills its Manager dashboard panel with real data | **Not started.** The Manager dashboard already has placeholder panels for risks, budget and allocation. |

---

## 10. Non-functional notes

- **Scale:** 200 users and fewer than 10 projects is small. One MongoDB replica set (Atlas M10 or a self-hosted 3-node set) is plenty, and no caching layer is needed in v1.
- **Backups:** daily automated backups plus a tested restore (Atlas does this out of the box; a self-hosted set needs a scripted `mongodump`).
- **Security:** CSRF protection comes from server actions plus `SameSite=Lax`. Every input is validated with zod. No secrets are committed (`.env.local` is git-ignored). Dependencies are audited in CI.
- **Hosting:** **Vercel + MongoDB Atlas for now** (2026-12-16). Setup, settings and limits are in `docs/deployment.md`. Q6 stays open for the long-term choice.

---

## 11. Build vs. adopt — check before Phase 2

The requirements ask us to look at free/open-source options before investing. Mature self-hostable tools exist, for example **Plane, OpenProject, Taiga, Redmine**. Before we commit beyond Phase 1, we should spend a day checking whether one of them handles, with configuration alone:

1. Everyone can see all projects, but an employee can edit only their assigned tasks
2. A simple task-list mode that non-IT staff will accept
3. A Manager approval step inside a workflow
4. Self-hosting and licensing terms we're comfortable with

If one of them handles all four, adopting it is cheaper than building. If not (rule 1 is the most likely gap), that gap is the reason to build, and this design stands. *(Open question Q7.)*

---

## 12. Open questions for the team

| # | Question | Recommendation |
|---|---|---|
| Q1 | Are Scrum Master / Team Lead powers platform-wide or limited to their projects and teams? | **Decided** (§2): Scrum Master project settings and sprints are limited to their projects; their task access covers every project. Team Lead is limited to their team. |
| Q2 | Can Employees create tasks (for example report a bug or raise a request)? | Yes, in projects they're members of. They can edit the task only if it's assigned to them. |
| Q3 | Can Employees comment on tasks not assigned to them? | Yes. Commenting isn't modifying. |
| Q4 | Can Team Leads approve tasks, or only Managers and Scrum Masters? | **Decided:** Managers and the project's Scrum Masters (§4.2). Add Team Lead approval per status later if asked. |
| Q5 | Is the assignee's editable field list in §2.2 right? | As written |
| Q6 | Hosting: Azure, on-prem, or Vercel + Atlas? | Decide before Phase 1 ends (it affects SMTP and file storage) |
| Q7 | Run the build-vs-adopt check in §11? | Yes, one day, before Phase 2 |
| Q9 | Does a release have one epic or many? | **Decided:** many epics per release; an epic can span releases (§5). |
| Q8 | Can a user hold more than one role (for example a Team Lead who is also a Scrum Master on one project)? | One platform role, plus per-project Scrum Master assignment. That already covers this case. |
| Q10 | Should assignees be blocked from changing **due date** and **priority** (as §2.2 said), or keep the current behaviour where they can? | **Decided:** keep it. Assignees can change both; History records every change (§2.2). |
| Q11 | Per-project Scrum Masters: should Scrum Master rights (sprints, closing work, planning poker, seeing others' activity) apply only in projects where they're listed, with Managers choosing who is listed? Who can be picked: only people with `AAP-SPM-SM`, or anyone? | **Decided:** yes, except seeing others' activity, which stays role-wide. Only people with `AAP-SPM-SM`; a Manager sets them in project settings. Only Managers create projects (§2). |
| Q12 | Anyone can set any task's assignee (§2.2). Keep it, or let Employees only take unassigned tasks or hand over their own? | Keep for now. Narrow it if people reassign each other's work |
| Q13 | Done is limited to Managers and Scrum Masters. The original RBAC matrix gave Team Leads closure rights ("Mandatory Gate"). Should Team Leads be able to close their team's stories and bugs? | **Decided** (with Q11): no. Only Managers and the project's Scrum Masters close stories, bugs, spikes and tasks. Team Leads and Employees can close only sub-tasks assigned to them. |
| Q14 | Before any external (client/stakeholder) user signs in: verify AuthX tokens (needs AuthX's key, a verify endpoint or a public key), and remove email-only sign-in? | Yes, both, before the client role exists. **For now (2026-12-16) the Vercel deployment uses email-only sign-in on purpose** (`ALLOW_EMAIL_ONLY_LOGIN=true`) until AuthX is set up. |
