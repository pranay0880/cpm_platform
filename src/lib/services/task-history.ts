import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectStatus, SprintDoc, TaskDoc } from '@/lib/db/types';
import { peopleById, type PersonRef } from '@/lib/services/tasks';
import { PRIORITY_LABELS, TASK_TYPE_LABELS, type TaskPriority, type TaskType } from '@/lib/tasks/constants';

const HISTORY_LIMIT = 100;

export interface HistoryEntry {
  id: string;
  actor: PersonRef | null;
  at: Date;
  /** What happened, e.g. "changed the Status". */
  summary: string;
  /** Old and new value, when the change has short values worth showing. */
  from?: string;
  to?: string;
}

export const FIELD_LABELS: Record<string, string> = {
  title: 'Summary',
  type: 'Type',
  priority: 'Priority',
  assigneeId: 'Assignee',
  storyPoints: 'Story points',
  epicId: 'Epic',
  labels: 'Labels',
  description: 'Description',
  acceptanceCriteria: 'Acceptance criteria',
  dueDate: 'Due date',
};
/** Long text: say it changed, but don't print both versions. */
const LONG_TEXT_FIELDS = new Set(['description', 'acceptanceCriteria']);

const idOf = (value: unknown): string | null =>
  value instanceof ObjectId ? value.toHexString() : typeof value === 'string' && ObjectId.isValid(value) ? value : null;

/** People are AuthX EmpIds (strings). */
const personIdOf = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** The task's change log, newest first, written out as readable lines. */
export async function getTaskHistory(taskId: string, statuses: ProjectStatus[]): Promise<HistoryEntry[]> {
  const db = await getDb();
  const entries = await db
    .collection<ActivityDoc>(COLLECTIONS.activity)
    .find({ entityType: 'task', entityId: new ObjectId(taskId) })
    .sort({ at: -1 })
    .limit(HISTORY_LIMIT)
    .toArray();
  if (entries.length === 0) {
    return [];
  }

  // Collect every id the log mentions, then look the names up in one query per collection.
  const userIds = new Set<string>();
  const sprintIds = new Set<string>();
  const taskIds = new Set<string>();
  for (const entry of entries) {
    userIds.add(entry.actorId);
    for (const side of [entry.before, entry.after]) {
      const assignee = personIdOf(side?.assigneeId);
      const sprint = idOf(side?.sprintId);
      const epic = idOf(side?.epicId);
      if (assignee) userIds.add(assignee);
      if (sprint) sprintIds.add(sprint);
      if (epic) taskIds.add(epic);
    }
  }
  const toIds = (ids: Set<string>) => [...ids].map((id) => new ObjectId(id));
  const [userById, sprints, epics] = await Promise.all([
    peopleById(userIds),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ _id: { $in: toIds(sprintIds) } }, { projection: { name: 1 } })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ _id: { $in: toIds(taskIds) } }, { projection: { taskCode: 1, title: 1 } })
      .toArray(),
  ]);
  const sprintName = new Map(sprints.map((sprint) => [sprint._id.toHexString(), sprint.name]));
  const epicName = new Map(epics.map((epic) => [epic._id.toHexString(), `${epic.taskCode} ${epic.title}`]));
  const statusName = (id: unknown) => statuses.find((status) => status.id === id)?.name ?? 'Unknown';

  const fieldValue = (field: string, value: unknown): string => {
    if (value === null || value === undefined || value === '') {
      return 'None';
    }
    switch (field) {
      case 'assigneeId':
        return userById.get(personIdOf(value) ?? '')?.name ?? 'Former user';
      case 'epicId':
        return epicName.get(idOf(value) ?? '') ?? 'Deleted epic';
      case 'priority':
        return PRIORITY_LABELS[value as TaskPriority] ?? String(value);
      case 'type':
        return TASK_TYPE_LABELS[value as TaskType] ?? String(value);
      case 'labels':
        return Array.isArray(value) && value.length ? value.join(', ') : 'None';
      default:
        return String(value);
    }
  };

  const describe = (entry: ActivityDoc): Omit<HistoryEntry, 'id' | 'actor' | 'at'> => {
    switch (entry.action) {
      case 'task.created':
        return { summary: 'created this item' };
      case 'task.commented':
        return { summary: 'added a comment' };
      case 'task.status_changed':
        return {
          summary: 'changed the Status',
          from: statusName(entry.before?.statusId),
          to: statusName(entry.after?.statusId),
        };
      case 'task.sprint_changed': {
        const sprint = (side: Record<string, unknown> | null) =>
          idOf(side?.sprintId) ? (sprintName.get(idOf(side?.sprintId) ?? '') ?? 'Deleted sprint') : 'Backlog';
        return { summary: 'changed the Sprint', from: sprint(entry.before), to: sprint(entry.after) };
      }
      case 'task.attachment_added':
        return { summary: `attached ${String(entry.after?.name ?? 'a file')}` };
      case 'task.attachment_removed':
        return { summary: `removed the attachment ${String(entry.before?.name ?? '')}`.trim() };
      // The move itself is its own task.status_changed entry; the reason is in the comments.
      case 'task.approved':
        return { summary: `approved it in ${statusName(entry.before?.statusId)}` };
      case 'task.rejected':
        return { summary: `rejected it in ${statusName(entry.before?.statusId)}` };
      case 'task.blocked':
        return { summary: `marked it as blocked: ${String(entry.after?.reason ?? '')}`.trim() };
      case 'task.unblocked':
        return { summary: 'resolved the blocker' };
      case 'task.subtask_added':
        return { summary: `added sub-task ${String(entry.after?.taskCode ?? '')}`.trim() };
      case 'task.updated': {
        const field = Object.keys(entry.after ?? {})[0] ?? '';
        const label = FIELD_LABELS[field] ?? field;
        if (LONG_TEXT_FIELDS.has(field)) {
          return { summary: `updated the ${label}` };
        }
        return {
          summary: `changed the ${label}`,
          from: fieldValue(field, entry.before?.[field]),
          to: fieldValue(field, entry.after?.[field]),
        };
      }
      default:
        return { summary: 'made a change' };
    }
  };

  return entries.map((entry) => ({
    id: entry._id.toHexString(),
    actor: userById.get(entry.actorId) ?? null,
    at: entry.at,
    ...describe(entry),
  }));
}
