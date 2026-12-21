import type { SessionUser } from '@/lib/auth/session';

/**
 * Single source of truth for "who can do what" (docs/design.md §2.1).
 * Pure functions: every server action calls these before writing.
 *
 * Scrum Master rights are per project (Q11): they apply only in projects that list the person in
 * `scrumMasterIds`, and only while they still hold the Scrum Master role. Managers have them everywhere.
 * Task editing stays role-wide: a Scrum Master has full task access in every project (§2).
 */

/** The part of a project the per-project checks read. */
export interface ProjectRoles {
  scrumMasterIds: string[];
}

/** Runs this project: a Manager, or a Scrum Master listed on it. A missing project counts as not run. */
export function runsProject(user: SessionUser, project: ProjectRoles | null | undefined): boolean {
  if (user.role === 'manager') {
    return true;
  }
  return user.role === 'scrum_master' && Boolean(project?.scrumMasterIds.includes(user.id));
}

/** Choose a project's Scrum Masters (project settings): Managers only. */
export function canManageScrumMasters(user: SessionUser): boolean {
  return user.role === 'manager';
}

/** Change status / edit the allowed fields of a task. */
export function canEditTask(user: SessionUser, task: { assigneeId: string | null }): boolean {
  if (user.role === 'manager' || user.role === 'scrum_master') {
    return true;
  }
  // Team Leads also get their team's tasks once teams exist (Phase 1 admin).
  return task.assigneeId === user.id;
}

/** Everyone can comment on any task (design Q3). */
export function canCommentOnTask(): boolean {
  return true;
}

/** Everyone can move any task between the backlog and a sprint (design §2.2). */
export function canMoveTaskBetweenBacklogAndSprint(): boolean {
  return true;
}

/** Create a project: Managers only (Q11). They then pick its Scrum Masters in project settings. */
export function canCreateProject(user: SessionUser): boolean {
  return user.role === 'manager';
}

/** Create epics, stories, bugs and spikes: everyone, so people can raise their own tickets. */
export function canCreateWorkItem(): boolean {
  return true;
}

/** Create releases and create, start and complete sprints: whoever runs the project. */
export function canManageReleases(user: SessionUser, project: ProjectRoles | null | undefined): boolean {
  return runsProject(user, project);
}

/** The uploader, a Scrum Master or a Manager can remove an attachment. */
export function canDeleteAttachment(user: SessionUser, attachment: { uploaderId: string }): boolean {
  return user.role === 'manager' || user.role === 'scrum_master' || attachment.uploaderId === user.id;
}

/** See a person's activity feed: their own, or anyone's for a Manager or Scrum Master. */
export function canViewPersonActivity(user: SessionUser, personId: string): boolean {
  return user.role === 'manager' || user.role === 'scrum_master' || user.id === personId;
}

/** Message shown when canMoveToDone refuses. */
export const DONE_LOCKED_MESSAGE =
  'Only a Manager or this project’s Scrum Master can move this to Done. Move it to In Review instead.';

/**
 * Move a ticket into a Done-category status. Whoever runs the project closes stories, bugs, spikes and
 * tasks; everyone else can only finish sub-tasks (their own, as canEditTask still applies).
 */
export function canMoveToDone(
  user: SessionUser,
  task: { type: string },
  project: ProjectRoles | null | undefined,
): boolean {
  return task.type === 'subtask' || runsProject(user, project);
}

/**
 * Set a ticket's assignee, to yourself or anyone else: every role, on any ticket, so people can pick up
 * and hand over work without a Scrum Master. Only the Assignee field; other fields follow canEditTask.
 */
export function canAssignTask(): boolean {
  return true;
}

/** Message shown when canReopen refuses. */
export const REOPEN_LOCKED_MESSAGE =
  'This is done. Only a Manager or this project’s Scrum Master can move it out of Done. Add a comment if it needs more work.';

/**
 * Move a ticket out of a Done-category status (reopen it). Same people as closing (canMoveToDone): whoever runs
 * the project for stories, bugs, spikes, tasks and epics; sub-tasks also by their assignee (canEditTask still applies).
 */
export function canReopen(
  user: SessionUser,
  task: { type: string },
  project: ProjectRoles | null | undefined,
): boolean {
  return task.type === 'subtask' || runsProject(user, project);
}

/** Start and run a planning poker session (reveal, vote again, accept, skip, end): whoever runs the project. */
export function canRunPoker(user: SessionUser, project: ProjectRoles | null | undefined): boolean {
  return runsProject(user, project);
}

/** Connect, change or disconnect a project's Microsoft Teams channel: whoever runs the project. */
export function canManageTeamsChannel(user: SessionUser, project: ProjectRoles | null | undefined): boolean {
  return runsProject(user, project);
}

/** Mark statuses as "requires approval" (project settings → Workflow): whoever runs the project. */
export function canEditWorkflow(user: SessionUser, project: ProjectRoles | null | undefined): boolean {
  return runsProject(user, project);
}

/** Whoever runs the project can approve or reject (Q4: Managers and the project's Scrum Masters). */
export function canApprove(user: SessionUser, project: ProjectRoles | null | undefined): boolean {
  return runsProject(user, project);
}

/**
 * Approve or reject this ticket: an approver who didn't send it for approval themselves, so every approval is
 * a second person's sign-off. `requestedBy` is null for tickets that were waiting before approvals were recorded.
 */
export function canDecideApproval(
  user: SessionUser,
  project: ProjectRoles | null | undefined,
  approval: { requestedBy: string } | null | undefined,
): boolean {
  return canApprove(user, project) && approval?.requestedBy !== user.id;
}

/** Message shown when the approver is the person who asked for the approval. */
export const OWN_APPROVAL_MESSAGE = 'You sent this for approval, so someone else has to approve or reject it.';

/** Change how many credit points each rule gives, and the blocker SLA: Managers only. */
export function canEditCreditRules(user: SessionUser): boolean {
  return user.role === 'manager';
}

/** Give, change or remove Cadence access (the Access page): Admins and Managers. */
export function canManageAccess(user: SessionUser): boolean {
  return user.isAdmin || user.role === 'manager';
}

/** Give, change or remove Admin access: Admins only, so a Manager can't make themselves Admin. */
export function canManageAdmins(user: SessionUser): boolean {
  return user.isAdmin;
}

/** Remove someone's leave: the person on leave, whoever added it, or a Manager. (Anyone can add leave.) */
export function canRemoveLeave(user: SessionUser, leave: { personId: string; createdById: string }): boolean {
  return user.role === 'manager' || user.id === leave.personId || user.id === leave.createdById;
}
