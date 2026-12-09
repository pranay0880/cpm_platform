import type { ObjectId } from 'mongodb';
import type { ProjectTemplate, StatusCategory, TaskPriority, TaskType } from '@/lib/tasks/constants';

/** AuthX EmpId (e.g. "AA123"). People live in AuthX (src/lib/authx/directory.ts), not in this database. */
export type PersonId = string;

/** App-only settings for a person, keyed by their AuthX EmpId. AuthX itself is never written to. */
export interface UserSettingsDoc {
  _id: PersonId;
  /** "preset:<id>" or "upload:<version>"; missing/null shows initials. */
  avatar?: string | null;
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
  labels: string[];
  order: number;
  createdAt: Date;
  updatedAt: Date;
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
    | 'release.created'
    | 'task.updated'
    | 'task.subtask_added'
    | 'sprint.created'
    | 'task.attachment_added'
    | 'task.attachment_removed';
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
  createdAt: Date;
  updatedAt: Date;
}
