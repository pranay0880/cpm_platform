import type { ObjectId } from 'mongodb';
import type { ProjectTemplate, StatusCategory, TaskPriority, TaskType } from '@/lib/tasks/constants';
import type { TeamsEventKey } from '@/lib/teams/events';

/** AuthX EmpId (e.g. "AA123"). People live in AuthX (src/lib/authx/directory.ts), not in this database. */
export type PersonId = string;

/** App-only settings for a person, keyed by their AuthX EmpId. AuthX itself is never written to. */
export interface UserSettingsDoc {
  _id: PersonId;
  /** "preset:<id>" or "upload:<version>"; missing/null shows initials. */
  avatar?: string | null;
  /** Email for important notifications (docs/design.md §7.9). Missing means on. */
  emailNotifications?: boolean;
  updatedAt: Date;
}

/** A signed-in browser. The cookie holds a random token; only its SHA-256 is stored. */
export interface SessionDoc {
  _id: ObjectId;
  empId: PersonId;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface ProjectStatus {
  id: string;
  name: string;
  category: StatusCategory;
  order: number;
  requiresApproval: boolean;
}

/**
 * New-format project. `projectCode` (e.g. "CPM") is the short key shown in task codes.
 * Field name matches the unique index the earlier build left on this collection.
 */
export interface ProjectDoc {
  _id: ObjectId;
  projectCode: string;
  /** Number used in task keys: 1 → "P1-0001" (see src/lib/tasks/task-key.ts). */
  projectNumber: number;
  name: string;
  description: string;
  template: ProjectTemplate;
  statuses: ProjectStatus[];
  memberIds: PersonId[];
  teamIds: ObjectId[];
  scrumMasterIds: PersonId[];
  /** Incremented atomically to number new tasks. */
  taskCounter: number;
  status: 'active' | 'archived' | 'closure_requested' | 'closed';
  createdAt: Date;
  updatedAt: Date;
}

/** New-format task. `taskCode` is the key, e.g. "P1-0012" (src/lib/tasks/task-key.ts); it never changes. */
export interface TaskDoc {
  _id: ObjectId;
  projectId: ObjectId;
  taskCode: string;
  /** Serial within the project; the number in the key. */
  seq: number;
  type: TaskType;
  /** Sub-tasks only: the work item they belong to. */
  parentId: ObjectId | null;
  /** Work items (story, spike, bug, task) only: the epic that groups them. */
  epicId: ObjectId | null;
  title: string;
  description: string;
  statusId: string;
  assigneeId: PersonId | null;
  reporterId: PersonId;
  priority: TaskPriority;
  dueDate: Date | null;
  releaseId?: ObjectId | null;
  sprintId: ObjectId | null;
  /** Epics only: the releases this epic is part of (an epic can span releases). */
  releaseIds?: ObjectId[];
  storyPoints: number | null;
  /** Conditions that must hold for the item to be accepted. Older documents have none. */
  acceptanceCriteria?: string;
  /** People who get updates about this item (reporter, assignee, commenters). Older documents have none. */
  watcherIds?: PersonId[];
  /** The latest approval step (docs/design.md §4.2). Missing on tickets that never entered an approval status. */
  approval?: TaskApproval;
  labels: string[];
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Approval of a ticket in a status marked `requiresApproval`. Set to pending when it moves into such a status;
 * Approve moves it on, Reject (with a required comment) sends it back to `returnStatusId`.
 */
export interface TaskApproval {
  state: 'pending' | 'approved' | 'rejected';
  /** The approval status this decision is about. */
  statusId: string;
  /** Who moved it into the approval status; they can't approve it themselves. */
  requestedBy: PersonId;
  requestedAt: Date;
  /** Where Reject sends it: the status it came from. */
  returnStatusId: string | null;
  decidedBy: PersonId | null;
  decidedAt: Date | null;
  /** Required on reject, optional on approve. */
  comment: string | null;
}

export interface CommentDoc {
  _id: ObjectId;
  taskId: ObjectId;
  authorId: PersonId;
  body: string;
  createdAt: Date;
}

/** Append-only audit record. */
export interface ActivityDoc {
  _id: ObjectId;
  actorId: PersonId;
  action:
    | 'task.status_changed'
    | 'task.commented'
    | 'task.sprint_changed'
    | 'task.created'
    | 'project.created'
    | 'project.scrum_masters_changed'
    | 'release.created'
    | 'task.updated'
    | 'task.subtask_added'
    | 'sprint.created'
    | 'sprint.started'
    | 'sprint.completed'
    | 'task.attachment_added'
    | 'task.attachment_removed'
    | 'task.approved'
    | 'task.rejected'
    | 'project.workflow_changed';
  entityType: 'task' | 'project' | 'release' | 'sprint';
  entityId: ObjectId;
  projectId: ObjectId;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  at: Date;
}

/** A delivery milestone in a project (R1, R2 …). Contains many epics and sprints. */
export interface ReleaseDoc {
  _id: ObjectId;
  projectId: ObjectId;
  /** 1 → "R1"; unique per project. */
  number: number;
  name: string;
  description: string;
  startDate: Date | null;
  /** Planned release date. */
  targetDate: Date | null;
  state: 'planned' | 'active' | 'released';
  createdAt: Date;
  updatedAt: Date;
}

/** A time-box inside one release (S1, S2 …). At most one active sprint per project. */
export interface SprintDoc {
  _id: ObjectId;
  projectId: ObjectId;
  releaseId: ObjectId;
  /** 1 → "S1"; unique per release. */
  number: number;
  name: string;
  goal: string;
  startDate: Date | null;
  endDate: Date | null;
  state: 'planned' | 'active' | 'closed';
  /** Set by "Start sprint". */
  startedAt?: Date;
  /** Story points in the sprint when it started (velocity's "committed"). */
  committedPoints?: number;
  /** Set by "Complete sprint". */
  completedAt?: Date;
  /** Story points done when the sprint was completed (velocity's "completed"). */
  completedPoints?: number;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationType =
  | 'mention'
  | 'commented'
  | 'assigned'
  | 'unassigned'
  | 'status_changed'
  | 'approval_needed'
  | 'approved'
  | 'rejected'
  | 'ready_to_close'
  | 'sprint_started'
  | 'sprint_completed'
  | 'due_soon'
  | 'overdue'
  | 'sprint_ending'
  | 'sprint_overdue'
  | 'poker_started';

/** One in-app notification for one person. Text is built when shown, from these fields. */
export interface NotificationDoc {
  _id: ObjectId;
  recipientId: PersonId;
  /** Who caused it; null for system reminders (due dates). */
  actorId: PersonId | null;
  type: NotificationType;
  projectId: ObjectId | null;
  taskId: ObjectId | null;
  /** What it is about, e.g. "P1-0004 Board columns overflow". */
  subject: string | null;
  /** Extra words for the message, e.g. the new status name. */
  detail: string | null;
  /** A short quote, e.g. the start of a comment. */
  excerpt: string | null;
  /** Where clicking it goes. */
  href: string;
  /** Set for reminders so each is created once (e.g. "due:<taskId>:2026-12-16"). */
  dedupeKey?: string;
  readAt: Date | null;
  createdAt: Date;
}

/** One item in a planning poker session. */
export interface PokerItem {
  taskId: ObjectId;
  /** pending → voting → revealed → estimated (or skipped). Only one item is voting or revealed at a time. */
  state: 'pending' | 'voting' | 'revealed' | 'estimated' | 'skipped';
  /** Starts at 1; "Vote again" clears the votes and adds one. */
  round: number;
  /** Card values as strings: "1", "2", "3", "5", "8", "13", "21", "?" or "coffee". */
  votes: { personId: PersonId; value: string }[];
  /** The story points accepted for the ticket. */
  finalPoints: number | null;
  /** When the current round of voting opened; voting closes POKER_VOTE_SECONDS later. */
  votingStartedAt?: Date | null;
}

/** A planning poker session: a facilitator, invited voters and a list of tickets to estimate. */
export interface PokerSessionDoc {
  _id: ObjectId;
  projectId: ObjectId;
  name: string;
  /** The Scrum Master or Manager who runs it (and votes too). */
  facilitatorId: PersonId;
  /** Who may vote, the facilitator included. */
  participantIds: PersonId[];
  items: PokerItem[];
  /** Index into items of the one on the table. */
  currentIndex: number;
  state: 'active' | 'ended';
  /** Incremented on every change: open session pages compare it to know when to reload. */
  version: number;
  createdAt: Date;
  updatedAt: Date;
  endedAt: Date | null;
}

/** A project's Microsoft Teams channel connection (Workflows webhook). One per project. */
export interface TeamsChannelDoc {
  _id: ObjectId;
  projectId: ObjectId;
  /** The webhook URL, AES-256-GCM encrypted with TEAMS_WEBHOOK_SECRET. Never sent to the browser. */
  webhook: string;
  /** Host of the webhook, shown so people can tell which workflow is connected. */
  webhookHost: string;
  enabled: boolean;
  events: TeamsEventKey[];
  /** Also post sub-task events (created, status, assignee, comments). */
  includeSubtasks: boolean;
  connectedBy: PersonId;
  connectedAt: Date;
  updatedBy: PersonId;
  updatedAt: Date;
  /** Result of the most recent post, shown on the settings page. */
  lastPost?: { at: Date; ok: boolean; message: string | null };
}
