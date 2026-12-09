# AAPMOR Project Hub — Design Document

| | |
|---|---|
| **Status** | Draft for team review (no code written yet) |
| **Date** | 2026-12-08 |
| **Stack** | Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · MongoDB (db `PMP`) · email/password login with server-side sessions |
| **Scale** | 50–200 employees · fewer than 10 active projects · IT and non-IT departments |

---

## 1. Goal and guiding principle

This is an internal project and task management platform for every department at AAPMOR, not just engineering.

**We take ideas from Jira, but we don't copy it.** Jira's flexibility (permission schemes, custom field engines, JQL, screen configurations, plugins) is built for organizations far larger than ours. At 50–200 people and fewer than 10 projects, that flexibility mostly turns into setup work and confusion. We build what we need and keep the data model open enough to grow later.

### Core rules (from the requirements)

1. **Everyone can see every project.** Visibility is open by default.
2. **Employees can change only the tasks assigned to them.** Broader edit rights come from role.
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
| **Scrum Master** | Creates and runs projects and sprints; full access to tasks | Project settings and sprints: **only projects where they are Scrum Master** (they become Scrum Master of any project they create). Tasks: **every project** |
| **Team Lead** | Coordinates a team; reviews tasks; can move any task between backlog and sprint | **Only their team's tasks, inside projects their team belongs to** (moving tasks between backlog and sprint: any task) |
| **Employee** | Does the assigned work; can move any task between backlog and sprint | **Only tasks assigned to them** (moving tasks between backlog and sprint: any task) |

> **Decided:** Scrum Masters can create projects. Project settings, workflows and sprints stay limited to the projects they run, so one Scrum Master can't reconfigure another department's project. Task permissions are not limited: a Scrum Master has full task access in every project.

**Safeguards, since Manager is the only top role:**
- The system refuses to demote or deactivate the **last active Manager**, so nobody can lock the organization out.
- Every role change, user deactivation and approval goes to the audit log (§5), so the Managers' own actions stay traceable.
- Keep **at least two Managers** active, so one absence doesn't block approvals or user admin.

### 2.1 Permission matrix

✅ = allowed · ◐ = allowed only within their scope (see table above) · — = not allowed

| Action | Manager | Scrum Master | Team Lead | Employee |
|---|:-:|:-:|:-:|:-:|
| **Platform** | | | | |
| Create / deactivate users, assign roles | ✅ | — | — | — |
| Manage departments & teams | ✅ | — | — | — |
| View audit log | ✅ | — | — | — |
| **Projects** | | | | |
| View all projects, boards, tasks | ✅ | ✅ | ✅ | ✅ |
| Create project | ✅ | ✅ | — | — |
| Edit project settings, workflow, members | ✅ | ◐ | — | — |
| Archive project | ✅ | — | — | — |
| Approve project closure | ✅ | — | — | — |
| **Sprints** (Scrum projects) | | | | |
| Create / start / close sprint | ✅ | ◐ | — | — |
| Move tasks between backlog and sprint | ✅ | ✅ | ✅ | ✅ |
| **Tasks** | | | | |
| Create task | ✅ | ✅ | ◐ | ◐ *(Q2)* |
| Assign / reassign task | ✅ | ✅ | ◐ | — |
| Edit *any* field of any task | ✅ | ✅ | ◐ | — |
| Edit own assigned task (allowed fields, §2.2) | ✅ | ✅ | ✅ | ✅ |
| Approve a task in an approval step (§4.2) | ✅ | ✅ | ◐ *(Q4)* | — |
| Comment on any task | ✅ | ✅ | ✅ | ✅ *(Q3)* |
| Delete task | ✅ | ✅ | — | — |
| **Reports** | | | | |
| View project & platform dashboards | ✅ | ✅ | ✅ | ✅ |

### 2.2 What "modify my assigned task" means

Being the assignee does **not** mean "edit everything". The assignee can change:

- Status (only through the project's allowed transitions)
- Description and checklist
- Comments, attachments, logged time
- Their own subtasks

The assignee **cannot** change: assignee, due date, priority, project, or approval decisions.

**Exception, for every role:** anyone can move **any** task between the backlog and a sprint, whether or not it is assigned to them. This is the only change an Employee can make to a task that isn't theirs, and the audit log records who moved it. Those belong to the Team Lead, Scrum Master or Manager. *(Open question Q5.)*

### 2.3 How permissions are enforced

- **One authorization function** decides everything: `can(user, action, resource) → boolean` in `src/lib/auth/permissions.ts`. It is the single source of truth, it is unit-tested against the matrix above, and every server action and route handler calls it.
- **Hidden in the UI isn't the same as forbidden.** The UI hides controls the user can't use, but the server always checks again.
- **`proxy.ts`** (Next 16's replacement for `middleware.ts`) only does a fast, optimistic check: is there a session cookie at all? If not, it redirects to `/login`. Real checks happen on the server close to the data (a small data access layer), because per the Next docs Proxy should not rely on shared modules or database calls.
- A denied action calls Next's `forbidden()` and shows a 403 page. A missing session calls `unauthorized()`.
- **Field-level checks for assignees:** the update handler compares the incoming fields with the fields that role/relationship may edit, and rejects the whole request if any field is outside that list. It does not silently drop fields.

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
{ _id, projectId, number: 1 (R1; unique per project), name, targetDate?,
  state: 'planned' | 'active' | 'released' }
```

### `sprints`
```ts
{ _id, projectId, releaseId, number: 1 (S1; unique per release), name, goal, startDate, endDate,
  state: 'planned' | 'active' | 'closed' }
```
Rule: at most one `active` sprint per project.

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
  approval?: { state: 'pending' | 'approved' | 'rejected', by, at, comment },
  order: number }   // board/backlog ordering
```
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
{ _id, actorId, action: 'task.status_changed' | 'user.role_changed' | ...,
  entityType, entityId, projectId?, before?, after?, at }
```
Every write goes through the same service layer, and that layer writes an `activity` row **in the same transaction** as the change (MongoDB transactions need a replica set; Atlas has one). The audit log also feeds the task history tab.

### Later phases
`notifications`, `attachments` (files stored outside Mongo, for example object storage; to decide), `timeLogs`.

---

## 6. Authentication and sessions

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
| Approvals inbox | Manager | Tasks waiting for my approval; project closure requests |
| Reports | All | Per project: progress by category, overdue tasks, sprint burndown. Platform: workload by person/team |
| Admin → Users, Departments & Teams | Manager | |
| Admin → Audit log | Manager | Filter by user, project, action |

Accessibility target: **WCAG 2.2 AA**. Board drag-and-drop must also work from the keyboard, for example a "Move to…" menu on each card.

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

| Phase | Scope | Done when |
|---|---|---|
| **1. Foundation** | Mongo connection, indexes, seed script, login/logout/sessions, change password, user admin, departments/teams, `can()` with tests, audit log | A Manager can sign in, create users with each role, and deactivate them |
| **2. Projects & tasks** | Projects (3 templates), members, tasks CRUD, task keys, assignee-only editing, comments, board, My Work | An Employee can see every project but edit only their own tasks; blocked edits get a 403 |
| **3. Scrum** | Backlog, sprints, story points, sprint board, close-sprint flow (move unfinished tasks) | A Scrum Master can run a full sprint |
| **4. Workflows & approvals** | Custom statuses + categories, optional transitions, approval steps, approvals inbox, project closure approval | A non-IT approval flow works end to end |
| **5. Reports** | Project dashboard, overdue list, burndown, workload | Managers can answer "what's late and who's overloaded?" |
| **6. Notifications** | Email via SMTP (assigned, approval needed, due soon), in-app notifications | Matches `SMTP_*` in `.env.example` |
| **7. Later** | Attachments, search, time logs, CSV export | |

---

## 10. Non-functional notes

- **Scale:** 200 users and fewer than 10 projects is small. One MongoDB replica set (Atlas M10 or a self-hosted 3-node set) is plenty, and no caching layer is needed in v1.
- **Backups:** daily automated backups plus a tested restore (Atlas does this out of the box; a self-hosted set needs a scripted `mongodump`).
- **Security:** CSRF protection comes from server actions plus `SameSite=Lax`. Every input is validated with zod. No secrets are committed (`.env.local` is git-ignored). Dependencies are audited in CI.
- **Hosting:** to decide (Q6).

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
| Q4 | Can Team Leads approve tasks, or only Managers and Scrum Masters? | Managers and Scrum Masters in v1; add Team Lead approval per status later if asked |
| Q5 | Is the assignee's editable field list in §2.2 right? | As written |
| Q6 | Hosting: Azure, on-prem, or Vercel + Atlas? | Decide before Phase 1 ends (it affects SMTP and file storage) |
| Q7 | Run the build-vs-adopt check in §11? | Yes, one day, before Phase 2 |
| Q9 | Does a release have one epic or many? | **Decided:** many epics per release; an epic can span releases (§5). |
| Q8 | Can a user hold more than one role (for example a Team Lead who is also a Scrum Master on one project)? | One platform role, plus per-project Scrum Master assignment. That already covers this case. |
