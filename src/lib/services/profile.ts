import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ProjectStatus, ReleaseDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { getPerson } from '@/lib/authx/directory';
import type { UserRole } from '@/lib/auth/roles';
import { FIELD_LABELS } from '@/lib/services/task-history';
import { companyToday } from '@/lib/sprints/next';
import { PRIORITY_RANK, type StatusCategory, type TaskPriority, type TaskType } from '@/lib/tasks/constants';

/** Activity entries shown by default, and the most the "show older" link can ask for. */
export const ACTIVITY_PAGE = 30;
export const ACTIVITY_MAX = 300;
const WORK_LIMIT = 50;
/** Days in the progress chart, today included. */
const DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';

export interface ProfileWorkItem {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  storyPoints: number | null;
  status: ProjectStatus | null;
  projectName: string;
}

/** Tickets assigned to the person in one status (merged by name across projects). */
export interface StatusBreakdown {
  name: string;
  category: StatusCategory;
  items: number;
  points: number;
}

export interface ProfileActivity {
  id: string;
  at: Date;
  /** e.g. "changed the status of", "commented on". */
  verb: string;
  /** The thing acted on, with a link when it still exists. */
  target: { label: string; href: string | null };
  /** What changed, when it's short enough to show: "In Progress → In Review". */
  detail: string | null;
  /** The logged action, e.g. "task.status_changed"; picks the timeline icon. */
  action: ActivityDoc['action'];
  /** For status changes: both statuses, so they can be drawn as board-coloured pills. */
  statusChange: { from: ActivityStatus; to: ActivityStatus } | null;
}

export interface ActivityStatus {
  id: string;
  name: string;
  category: StatusCategory;
}

/** One calendar day (company time zone) of the person's assigned work, with running totals for the month. */
export interface ProgressDay {
  /** e.g. "14 Dec". */
  label: string;
  /** YYYY-MM-DD. */
  date: string;
  completedPoints: number;
  startedPoints: number;
  /** Running totals from the first day of the chart up to and including this day. */
  totalCompleted: number;
  totalStarted: number;
}

export interface MonthlyProgress {
  days: ProgressDay[];
  /** Over the whole chart: tickets finished and started, and the person's own comments. */
  month: {
    completedItems: number;
    completedPoints: number;
    startedItems: number;
    startedPoints: number;
    comments: number;
  };
  /** Points completed in the last 7 days, today included. */
  lastWeekPoints: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string | null;
  jobTitle: string | null;
  team: string | null;
  managerName: string | null;
  stats: { open: number; inProgress: number; done: number; openPoints: number; donePoints: number };
  byStatus: StatusBreakdown[];
  openWork: ProfileWorkItem[];
  /** Null when the viewer may not see this person's activity; the log is then never read. */
  activity: ProfileActivity[] | null;
  /** True when older entries exist beyond `activity`. */
  activityHasMore: boolean;
  /** Null under the same rule as `activity`. */
  progress: MonthlyProgress | null;
}

const VERBS: Record<ActivityDoc['action'], string> = {
  'task.created': 'created',
  'task.status_changed': 'changed the status of',
  'task.commented': 'commented on',
  'task.sprint_changed': 'moved',
  'task.updated': 'updated',
  'task.subtask_added': 'added a sub-task to',
  'task.attachment_added': 'attached a file to',
  'task.attachment_removed': 'removed an attachment from',
  'project.created': 'created the project',
  'project.scrum_masters_changed': 'changed the Scrum Masters of',
  'project.workflow_changed': 'changed the approval steps of',
  'task.approved': 'approved',
  'task.rejected': 'rejected',
  'release.created': 'created the release',
  'sprint.created': 'created the sprint',
  'sprint.started': 'started the sprint',
  'sprint.completed': 'completed the sprint',
  'task.blocked': 'marked as blocked',
  'task.unblocked': 'resolved the blocker on',
  'release.released': 'released',
  'project.deadline_changed': 'changed the deadline of',
  'project.completed': 'completed the project',
};

const CATEGORY_ORDER: Record<StatusCategory, number> = { todo: 0, in_progress: 1, done: 2 };

const ymd = (date: Date) => date.toISOString().slice(0, 10);
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** The company-time-zone calendar day of `at`, as YYYY-MM-DD. */
const dayOf = (at: Date) => ymd(companyToday(at, TIME_ZONE));

const idString = (value: unknown): string | null =>
  value instanceof ObjectId ? value.toHexString() : typeof value === 'string' ? value : null;

/**
 * Everything the profile page shows for one person, or null if there is no such user.
 * Pass `includeActivity` from canViewPersonActivity; when false the activity log and progress are not queried.
 */
export async function getUserProfile(
  userId: string,
  {
    includeActivity,
    activityLimit = ACTIVITY_PAGE,
    now = new Date(),
  }: { includeActivity: boolean; activityLimit?: number; now?: Date },
): Promise<UserProfile | null> {
  const db = await getDb();
  const id = userId;
  const user = await getPerson(userId);
  if (!user) {
    return null;
  }
  const limit = Math.min(Math.max(activityLimit, ACTIVITY_PAGE), ACTIVITY_MAX);
  const firstDay = new Date(companyToday(now, TIME_ZONE).getTime() - (DAYS - 1) * DAY_MS);
  // A day early, so the time zone never drops events from the first day; dayOf() buckets them exactly.
  const windowStart = new Date(firstDay.getTime() - DAY_MS);

  const assigned = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find({ assigneeId: id, type: { $nin: ['epic'] } })
    .toArray();

  const [activityPage, statusEvents, ownRecent] = includeActivity
    ? await Promise.all([
        db
          .collection<ActivityDoc>(COLLECTIONS.activity)
          .find({ actorId: id })
          .sort({ at: -1 })
          .limit(limit + 1)
          .toArray(),
        // Status changes to their tickets by anyone: Done is set by a Manager or Scrum Master, not the assignee.
        db
          .collection<ActivityDoc>(COLLECTIONS.activity)
          .find({
            action: 'task.status_changed',
            entityId: { $in: assigned.map((task) => task._id) },
            at: { $gte: windowStart },
          })
          .sort({ at: 1 })
          .toArray(),
        db
          .collection<ActivityDoc>(COLLECTIONS.activity)
          .find(
            { actorId: id, action: 'task.commented', at: { $gte: windowStart } },
            { projection: { action: 1, at: 1 } },
          )
          .toArray(),
      ])
    : [[], [], []];
  const activityHasMore = activityPage.length > limit;
  const activity = activityPage.slice(0, limit);

  // Projects for status lookups and names, plus the entities the activity mentions.
  const idsOf = (entityType: ActivityDoc['entityType']) =>
    activity.filter((entry) => entry.entityType === entityType).map((entry) => entry.entityId);
  const projectIds = [
    ...new Set([...assigned.map((task) => task.projectId), ...activity.map((entry) => entry.projectId)].map(String)),
  ].map((value) => new ObjectId(value));
  const sprintIdsInActivity = activity
    .filter((entry) => entry.action === 'task.sprint_changed')
    .flatMap((entry) => [idString(entry.before?.sprintId), idString(entry.after?.sprintId)])
    .filter((value): value is string => value !== null && ObjectId.isValid(value))
    .map((value) => new ObjectId(value));
  const [projects, activityTasks, releases, sprints] = await Promise.all([
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .find({ _id: { $in: projectIds } }, { projection: { name: 1, projectCode: 1, statuses: 1 } })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ _id: { $in: idsOf('task') } }, { projection: { taskCode: 1, title: 1 } })
      .toArray(),
    db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .find({ _id: { $in: idsOf('release') } }, { projection: { number: 1, name: 1, projectId: 1 } })
      .toArray(),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ _id: { $in: [...idsOf('sprint'), ...sprintIdsInActivity] } }, { projection: { name: 1, projectId: 1 } })
      .toArray(),
  ]);
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  const statusIn = (projectId: ObjectId, statusId: unknown) =>
    projectById.get(projectId.toHexString())?.statuses.find((status) => status.id === statusId) ?? null;
  const statusOf = (task: TaskDoc) => statusIn(task.projectId, task.statusId);

  const withStatus = assigned.map((task) => ({ task, status: statusOf(task) }));
  const open = withStatus
    .filter(({ status }) => status?.category !== 'done')
    .sort(
      (a, b) =>
        PRIORITY_RANK[b.task.priority] - PRIORITY_RANK[a.task.priority] ||
        b.task.updatedAt.getTime() - a.task.updatedAt.getTime(),
    );
  const done = withStatus.filter(({ status }) => status?.category === 'done');
  const pointsOf = (task: TaskDoc) => task.storyPoints ?? 0;

  // Tickets per status, merged by name so "In Progress" in two projects is one row.
  const breakdown = new Map<string, StatusBreakdown>();
  for (const { task, status } of withStatus) {
    const name = status?.name ?? 'Unknown status';
    const row = breakdown.get(name.toLowerCase()) ?? {
      name,
      category: status?.category ?? 'todo',
      items: 0,
      points: 0,
    };
    row.items += 1;
    row.points += pointsOf(task);
    breakdown.set(name.toLowerCase(), row);
  }
  const byStatus = [...breakdown.values()].sort(
    (a, b) => CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] || a.name.localeCompare(b.name),
  );

  const progress = includeActivity ? buildProgress() : null;

  function buildProgress(): MonthlyProgress {
    const days: ProgressDay[] = Array.from({ length: DAYS }, (_, index) => {
      const day = new Date(firstDay.getTime() + index * DAY_MS);
      return {
        label: dayLabel.format(day),
        date: ymd(day),
        completedPoints: 0,
        startedPoints: 0,
        totalCompleted: 0,
        totalStarted: 0,
      };
    });
    const dayByDate = new Map(days.map((day) => [day.date, day]));
    const taskById = new Map(assigned.map((task) => [task._id.toHexString(), task]));

    // Completed: the last move into Done, only for tickets still Done (a reopened ticket doesn't count).
    const lastDone = new Map<string, Date>();
    // Started: the first move into an in-progress status in the month, once per ticket.
    const started = new Set<string>();
    let startedItems = 0;
    for (const event of statusEvents) {
      const task = taskById.get(event.entityId.toHexString());
      const category = task ? statusIn(task.projectId, event.after?.statusId)?.category : undefined;
      if (!task || !category) {
        continue;
      }
      const key = task._id.toHexString();
      if (category === 'done') {
        lastDone.set(key, event.at);
      } else if (category === 'in_progress' && !started.has(key)) {
        const day = dayByDate.get(dayOf(event.at));
        if (day) {
          started.add(key);
          startedItems += 1;
          day.startedPoints += pointsOf(task);
        }
      }
    }
    let completedItems = 0;
    for (const { task } of done) {
      const at = lastDone.get(task._id.toHexString());
      const day = at ? dayByDate.get(dayOf(at)) : undefined;
      if (day) {
        completedItems += 1;
        day.completedPoints += pointsOf(task);
      }
    }

    let totalCompleted = 0;
    let totalStarted = 0;
    for (const day of days) {
      totalCompleted += day.completedPoints;
      totalStarted += day.startedPoints;
      day.totalCompleted = totalCompleted;
      day.totalStarted = totalStarted;
    }
    const firstDate = days[0]?.date ?? '';
    return {
      days,
      month: {
        completedItems,
        completedPoints: totalCompleted,
        startedItems,
        startedPoints: totalStarted,
        comments: ownRecent.filter((entry) => dayOf(entry.at) >= firstDate).length,
      },
      lastWeekPoints: days.slice(-7).reduce((sum, day) => sum + day.completedPoints, 0),
    };
  }

  const taskById = new Map(activityTasks.map((task) => [task._id.toHexString(), task]));
  const releaseById = new Map(releases.map((release) => [release._id.toHexString(), release]));
  const sprintById = new Map(sprints.map((sprint) => [sprint._id.toHexString(), sprint]));
  const targetOf = (entry: ActivityDoc): ProfileActivity['target'] => {
    const key = entry.entityId.toHexString();
    const project = projectById.get(entry.projectId.toHexString());
    switch (entry.entityType) {
      case 'task': {
        const task = taskById.get(key);
        return task
          ? { label: `${task.taskCode} ${task.title}`, href: `/tasks/${task.taskCode}` }
          : { label: 'a deleted item', href: null };
      }
      case 'project':
        return project
          ? { label: project.name, href: `/projects/${project.projectCode}` }
          : { label: 'a deleted project', href: null };
      case 'release': {
        const release = releaseById.get(key);
        return release && project
          ? {
              label: `R${release.number} ${release.name}`,
              href: `/projects/${project.projectCode}/releases/${release.number}`,
            }
          : { label: 'a deleted release', href: null };
      }
      case 'sprint': {
        const sprint = sprintById.get(key);
        return sprint && project
          ? { label: sprint.name, href: `/projects/${project.projectCode}/board?sprint=${key}` }
          : { label: 'a deleted sprint', href: null };
      }
      default:
        return { label: 'an item', href: null };
    }
  };
  const statusChangeOf = (entry: ActivityDoc): ProfileActivity['statusChange'] => {
    if (entry.action !== 'task.status_changed') return null;
    const side = (statusId: unknown): ActivityStatus => {
      const status = statusIn(entry.projectId, statusId);
      return status
        ? { id: status.id, name: status.name, category: status.category }
        : { id: '', name: 'Unknown', category: 'todo' };
    };
    return { from: side(entry.before?.statusId), to: side(entry.after?.statusId) };
  };
  const detailOf = (entry: ActivityDoc): string | null => {
    switch (entry.action) {
      case 'task.status_changed': {
        const name = (statusId: unknown) => statusIn(entry.projectId, statusId)?.name ?? 'Unknown';
        return `${name(entry.before?.statusId)} → ${name(entry.after?.statusId)}`;
      }
      case 'task.sprint_changed': {
        const sprint = (side: Record<string, unknown> | null) => {
          const sprintId = idString(side?.sprintId);
          return sprintId ? (sprintById.get(sprintId)?.name ?? 'a deleted sprint') : 'Backlog';
        };
        return `${sprint(entry.before)} → ${sprint(entry.after)}`;
      }
      case 'task.updated': {
        const field = Object.keys(entry.after ?? {})[0];
        return field ? `${FIELD_LABELS[field] ?? field}` : null;
      }
      case 'task.attachment_added':
        return typeof entry.after?.name === 'string' ? entry.after.name : null;
      case 'task.attachment_removed':
        return typeof entry.before?.name === 'string' ? entry.before.name : null;
      case 'task.subtask_added':
        return typeof entry.after?.taskCode === 'string' ? entry.after.taskCode : null;
      default:
        return null;
    }
  };

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    jobTitle: user.jobTitle,
    team: user.team,
    managerName: user.managerName,
    stats: {
      open: open.length,
      inProgress: open.filter(({ status }) => status?.category === 'in_progress').length,
      done: done.length,
      openPoints: open.reduce((sum, { task }) => sum + pointsOf(task), 0),
      donePoints: done.reduce((sum, { task }) => sum + pointsOf(task), 0),
    },
    byStatus,
    openWork: open.slice(0, WORK_LIMIT).map(({ task, status }) => ({
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      priority: task.priority,
      storyPoints: task.storyPoints,
      status,
      projectName: projectById.get(task.projectId.toHexString())?.name ?? '',
    })),
    activity: includeActivity
      ? activity.map((entry) => ({
          id: entry._id.toHexString(),
          at: entry.at,
          verb: VERBS[entry.action] ?? 'changed',
          target: targetOf(entry),
          detail: detailOf(entry),
          action: entry.action,
          statusChange: statusChangeOf(entry),
        }))
      : null,
    activityHasMore,
    progress,
  };
}
