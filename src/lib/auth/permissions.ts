import type { SessionUser } from '@/lib/auth/session';

/**
 * Single source of truth for "who can do what" (docs/design.md §2.1).
 * Pure functions: every server action calls these before writing.
 */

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

/** Create a project: Manager and Scrum Master (design §2.1). */
export function canCreateProject(user: SessionUser): boolean {
  return user.role === 'manager' || user.role === 'scrum_master';
}

/** Create epics, stories, bugs and spikes: everyone, so people can raise their own tickets. */
export function canCreateWorkItem(): boolean {
  return true;
}

/** Create and edit releases: Manager and Scrum Master (release planning). */
export function canManageReleases(user: SessionUser): boolean {
  return user.role === 'manager' || user.role === 'scrum_master';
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
  'Only a Manager or Scrum Master can move this to Done. Move it to In Review instead.';

/**
 * Move a ticket into a Done-category status. Managers and Scrum Masters close stories, bugs, spikes and
 * tasks; Team Leads and Employees can only finish sub-tasks (their own, as canEditTask still applies).
 */
export function canMoveToDone(user: SessionUser, task: { type: string }): boolean {
  return user.role === 'manager' || user.role === 'scrum_master' || task.type === 'subtask';
}

/**
 * Set a ticket's assignee, to yourself or anyone else: every role, on any ticket, so people can pick up
 * and hand over work without a Scrum Master. Only the Assignee field; other fields follow canEditTask.
 */
export function canAssignTask(): boolean {
  return true;
}

/** Start and run a planning poker session (reveal, vote again, accept, skip, end): Manager and Scrum Master. */
export function canRunPoker(user: SessionUser): boolean {
  return user.role === 'manager' || user.role === 'scrum_master';
}

/** Connect, change or disconnect a project's Microsoft Teams channel: Manager and Scrum Master. */
export function canManageTeamsChannel(user: SessionUser): boolean {
  return user.role === 'manager' || user.role === 'scrum_master';
}
