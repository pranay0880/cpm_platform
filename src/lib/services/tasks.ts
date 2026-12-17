import 'server-only';
import { ObjectId, type Filter } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { CommentDoc, ProjectDoc, ProjectStatus, SprintDoc, TaskDoc } from '@/lib/db/types';
import { findPeople, type Person } from '@/lib/authx/directory';
import type { UserRole } from '@/lib/auth/roles';
import { PRIORITY_RANK, type TaskPriority, type TaskType } from '@/lib/tasks/constants';
import { isAwaitingApproval, statusAfterApproval, statusAfterRejection } from '@/lib/tasks/approval';

export const ASSIGNED_PAGE_SIZE = 10;

export interface AssignedTaskRow {
  id: string;
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  statusName: string;
  /** Parent's code for sub-tasks, shown as "PARENT / title". */
  parentCode: string | null;
}

export interface AssignedTasksPage {
  rows: AssignedTaskRow[];
  total: number;
  page: number;
  pageCount: number;
}

/**
 * Open (not Done) tasks assigned to the given user, highest priority first.
 * Callers pass the signed-in user's id from requireUser() — never a client-supplied id.
 */
export async function getAssignedOpenTasks(userId: string, page: number): Promise<AssignedTasksPage> {
  const db = await getDb();
  const tasks = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find({ assigneeId: userId, type: { $exists: true } })
    .toArray();

  const projectIds = [...new Set(tasks.map((task) => task.projectId.toHexString()))].map((id) => new ObjectId(id));
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ _id: { $in: projectIds } }, { projection: { statuses: 1 } })
    .toArray();
  const statusById = new Map(
    projects.flatMap((project) =>
      project.statuses.map((status) => [`${project._id.toHexString()}:${status.id}`, status] as const),
    ),
  );

  const parentIds = tasks.flatMap((task) => (task.parentId ? [task.parentId] : []));
  const parents = parentIds.length
    ? await db
        .collection<TaskDoc>(COLLECTIONS.tasks)
        .find({ _id: { $in: parentIds } }, { projection: { taskCode: 1 } })
        .toArray()
    : [];
  const parentCodeById = new Map(parents.map((parent) => [parent._id.toHexString(), parent.taskCode]));

  const open = tasks
    .map((task) => ({ task, status: statusById.get(`${task.projectId.toHexString()}:${task.statusId}`) }))
    .filter(({ status }) => status?.category !== 'done')
    .sort(
      (a, b) =>
        PRIORITY_RANK[b.task.priority] - PRIORITY_RANK[a.task.priority] ||
        b.task.updatedAt.getTime() - a.task.updatedAt.getTime(),
    );

  const pageCount = Math.max(1, Math.ceil(open.length / ASSIGNED_PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * ASSIGNED_PAGE_SIZE;

  return {
    total: open.length,
    page: current,
    pageCount,
    rows: open.slice(start, start + ASSIGNED_PAGE_SIZE).map(({ task, status }) => ({
      id: task._id.toHexString(),
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      priority: task.priority,
      statusName: status?.name ?? 'Unknown',
      parentCode: task.parentId ? (parentCodeById.get(task.parentId.toHexString()) ?? null) : null,
    })),
  };
}

export interface PersonRef {
  id: string;
  name: string;
  /** Shown on the profile card when a name is clicked. */
  email?: string;
  role?: UserRole;
  avatar?: string | null;
}

export interface RelatedTask {
  taskCode: string;
  title: string;
  type: TaskType;
  status: ProjectStatus | null;
  assigneeName: string | null;
}

/** The ticket's approval step, as the task page shows it (docs/design.md §4.2). */
export interface TaskApprovalView {
  /** Waiting in an approval status: only Approve or Reject moves it on. */
  awaiting: boolean;
  /** Who sent it for approval (null for tickets that were waiting before approvals were recorded). */
  requestedBy: PersonRef | null;
  requestedAt: Date | null;
  /** Status names Approve and Reject lead to; approveTo is null when this is the last status. */
  approveTo: string | null;
  rejectTo: string;
  /** The latest decision, shown after it was made. */
  lastDecision: {
    state: 'approved' | 'rejected';
    by: PersonRef | null;
    at: Date;
    statusName: string;
    comment: string | null;
  } | null;
}

export interface TaskDetail {
  id: string;
  taskCode: string;
  title: string;
  description: string;
  acceptanceCriteria: string;
  type: TaskType;
  priority: TaskPriority;
  status: ProjectStatus;
  storyPoints: number | null;
  /** Midnight UTC of the due day (lib/tasks/due-date.ts), or null. */
  dueDate: Date | null;
  labels: string[];
  /** Name of the sprint the task is in, or null for the backlog. */
  sprintName: string | null;
  /** The sprint's id, or null for the backlog. */
  sprintId: string | null;
  /** State of the ticket's sprint; work in a closed sprint stays there. */
  sprintState: SprintDoc['state'] | null;
  /** Work items only: the project's open sprints (active first, then planned) the Sprint field can move it to. */
  sprintOptions: { id: string; name: string; state: SprintDoc['state'] }[];
  createdAt: Date;
  updatedAt: Date;
  assignee: PersonRef | null;
  reporter: PersonRef | null;
  parent: { taskCode: string; title: string } | null;
  /** The epic this work item belongs to. */
  epic: { id: string; taskCode: string; title: string } | null;
  /** Epics of the same project, for the Epic edit list. */
  epicOptions: { id: string; taskCode: string; title: string }[];
  project: { name: string; projectCode: string; statuses: ProjectStatus[]; scrumMasterIds: string[] };
  subtasks: RelatedTask[];
  /** Epics only: the work items grouped under it. */
  epicItems: RelatedTask[];
  comments: { id: string; author: PersonRef | null; body: string; createdAt: Date }[];
  /** Null when the ticket never met an approval step. */
  approval: TaskApprovalView | null;
  /** Set while something blocks the work. */
  blocked: { reason: string; by: PersonRef | null; since: Date } | null;
}

/** AuthX people by EmpId, as the small shape pages need. */
export async function peopleById(ids: Iterable<string | null | undefined>): Promise<Map<string, PersonRef>> {
  const people = await findPeople(ids);
  return new Map([...people].map(([id, person]) => [id, toPersonRef(person)]));
}

function toPersonRef(person: Person): PersonRef {
  return { id: person.id, name: person.name, email: person.email, role: person.role, avatar: person.avatar };
}

/** Everything the task page shows. Everyone can view every task, so no access filter here. */
export async function getTaskDetail(taskCode: string): Promise<TaskDetail | null> {
  const db = await getDb();
  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  // `type` filter keeps the earlier build's task documents (same collection) out.
  const task = await tasks.findOne({ taskCode, type: { $exists: true } });
  if (!task) {
    return null;
  }
  const project = await db.collection<ProjectDoc>(COLLECTIONS.projects).findOne({ _id: task.projectId });
  if (!project) {
    return null;
  }

  const isWorkItem = task.type !== 'epic' && task.type !== 'subtask';
  const sprintFilters: Filter<SprintDoc>[] = [
    ...(task.sprintId ? [{ _id: task.sprintId }] : []),
    ...(isWorkItem ? [{ projectId: task.projectId, state: { $in: ['active', 'planned'] as SprintDoc['state'][] } }] : []),
  ];
  const [parent, epic, subtasks, epicItems, comments, projectEpics, sprintDocs] = await Promise.all([
    task.parentId ? tasks.findOne({ _id: task.parentId }, { projection: { taskCode: 1, title: 1 } }) : null,
    task.epicId ? tasks.findOne({ _id: task.epicId }, { projection: { taskCode: 1, title: 1 } }) : null,
    tasks.find({ parentId: task._id }).sort({ order: 1, createdAt: 1 }).toArray(),
    task.type === 'epic' ? tasks.find({ epicId: task._id }).sort({ seq: 1 }).toArray() : [],
    db.collection<CommentDoc>(COLLECTIONS.comments).find({ taskId: task._id }).sort({ createdAt: -1 }).toArray(),
    task.type === 'epic' || task.type === 'subtask'
      ? []
      : tasks
          .find({ projectId: task.projectId, type: 'epic' }, { projection: { taskCode: 1, title: 1 } })
          .sort({ seq: 1 })
          .toArray(),
    // The ticket's own sprint (any state) and, for work items, the open sprints it can move to.
    sprintFilters.length === 0
      ? []
      : db
          .collection<SprintDoc>(COLLECTIONS.sprints)
          .find({ $or: sprintFilters }, { projection: { name: 1, state: 1, startDate: 1, number: 1 } })
          .sort({ startDate: 1, number: 1 })
          .toArray(),
  ]);
  const ownSprint = task.sprintId ? (sprintDocs.find((doc) => doc._id.equals(task.sprintId!)) ?? null) : null;

  const people = await peopleById([
    ...(task.assigneeId ? [task.assigneeId] : []),
    task.reporterId,
    ...[...subtasks, ...epicItems].flatMap((related) => (related.assigneeId ? [related.assigneeId] : [])),
    ...comments.map((comment) => comment.authorId),
    task.approval?.requestedBy,
    task.approval?.decidedBy,
    task.blocked?.by,
  ]);
  const statusOf = (statusId: string) => project.statuses.find((status) => status.id === statusId) ?? null;
  const sortedStatuses = [...project.statuses].sort((a, b) => a.order - b.order);
  const toRelated = (related: TaskDoc): RelatedTask => ({
    taskCode: related.taskCode,
    title: related.title,
    type: related.type,
    status: statusOf(related.statusId),
    assigneeName: related.assigneeId ? (people.get(related.assigneeId)?.name ?? null) : null,
  });

  return {
    id: task._id.toHexString(),
    taskCode: task.taskCode,
    title: task.title,
    description: task.description,
    acceptanceCriteria: task.acceptanceCriteria ?? '',
    type: task.type,
    priority: task.priority,
    status: statusOf(task.statusId) ?? sortedStatuses[0],
    storyPoints: task.storyPoints,
    dueDate: task.dueDate ?? null,
    labels: task.labels,
    sprintName: ownSprint?.name ?? null,
    sprintId: ownSprint?._id.toHexString() ?? null,
    sprintState: ownSprint?.state ?? null,
    sprintOptions: isWorkItem
      ? sprintDocs
          .filter((doc) => doc.state === 'active' || doc.state === 'planned')
          .sort((a, b) => Number(b.state === 'active') - Number(a.state === 'active'))
          .map((doc) => ({ id: doc._id.toHexString(), name: doc.name, state: doc.state }))
      : [],
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    assignee: task.assigneeId ? (people.get(task.assigneeId) ?? null) : null,
    reporter: people.get(task.reporterId) ?? null,
    parent: parent ? { taskCode: parent.taskCode, title: parent.title } : null,
    epic: epic ? { id: epic._id.toHexString(), taskCode: epic.taskCode, title: epic.title } : null,
    epicOptions: projectEpics.map((item) => ({
      id: item._id.toHexString(),
      taskCode: item.taskCode,
      title: item.title,
    })),
    project: {
      name: project.name,
      projectCode: project.projectCode,
      statuses: sortedStatuses,
      scrumMasterIds: project.scrumMasterIds ?? [],
    },
    subtasks: subtasks.map(toRelated),
    epicItems: epicItems.map(toRelated),
    comments: comments.map((comment) => ({
      id: comment._id.toHexString(),
      author: people.get(comment.authorId) ?? null,
      body: comment.body,
      createdAt: comment.createdAt,
    })),
    approval: approvalView(task, project.statuses, people),
    blocked: task.blocked
      ? { reason: task.blocked.reason, by: people.get(task.blocked.by) ?? null, since: task.blocked.since }
      : null,
  };
}

function approvalView(
  task: TaskDoc,
  statuses: ProjectStatus[],
  people: Map<string, PersonRef>,
): TaskApprovalView | null {
  const awaiting = isAwaitingApproval(task, statuses);
  const record = task.approval;
  if (!awaiting && !record) {
    return null;
  }
  const pending = awaiting && record?.state === 'pending' && record.statusId === task.statusId ? record : null;
  const decided =
    record && record.state !== 'pending' && record.decidedAt
      ? {
          state: record.state,
          by: record.decidedBy ? (people.get(record.decidedBy) ?? null) : null,
          at: record.decidedAt,
          statusName: statuses.find((status) => status.id === record.statusId)?.name ?? 'a removed status',
          comment: record.comment,
        }
      : null;
  return {
    awaiting,
    requestedBy: pending ? (people.get(pending.requestedBy) ?? null) : null,
    requestedAt: pending?.requestedAt ?? null,
    approveTo: statusAfterApproval(statuses, task.statusId)?.name ?? null,
    rejectTo: statusAfterRejection(statuses, task).name,
    lastDecision: decided,
  };
}
