import 'server-only';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, ReleaseDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import type { TaskType } from '@/lib/tasks/constants';
import { LEAVE_TYPE_LABELS } from '@/lib/leave/rules';
import { listLeaves, type LeaveEntry } from '@/lib/services/leave';

export type CalendarEventKind = 'due' | 'sprint_start' | 'sprint_end' | 'release' | 'deadline' | 'leave';
export type CalendarScope = 'mine' | 'all';

export interface CalendarEvent {
  /** Stable key for lists. */
  id: string;
  kind: CalendarEventKind;
  /** yyyy-mm-dd: dates are stored as midnight UTC of the day. */
  day: string;
  title: string;
  /** Ticket key for due dates (opens the side panel); null for other kinds. */
  taskCode: string | null;
  taskType: TaskType | null;
  href: string;
  projectCode: string;
  projectName: string;
  /** Due dates: the ticket is done. Releases: released. Deadlines: project completed. */
  done: boolean;
  /** Due dates: the assignee. Leave: the person on leave. */
  assigneeId: string | null;
  /** Due dates only: the assignee is on leave that day. */
  assigneeOnLeave: boolean;
  /** Leave only: the entry, listed under the calendar. */
  leaveId: string | null;
}

/** A sprint drawn as one thread from its start day to its end day. Days are yyyy-mm-dd. */
export interface SprintSpan {
  id: string;
  title: string;
  projectName: string;
  href: string;
  start: string;
  end: string;
  /** The sprint is closed. */
  done: boolean;
}

export interface CalendarData {
  events: CalendarEvent[];
  /** Sprints with both dates that overlap the range, oldest start first. */
  sprintSpans: SprintSpan[];
  /** Leave overlapping the range, for the list under the calendar. */
  leaves: LeaveEntry[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Everything dated between `from` and `to` (inclusive, midnight UTC): ticket due dates, sprint starts and ends,
 * release target dates, project deadlines and leave.
 *
 * "mine": tickets assigned to the user, plus the sprints, releases and deadlines of projects where they have
 * work or are a Scrum Master. A project filter narrows either scope. Leave is shown for the people of those
 * projects (assignees and Scrum Masters); "Everyone" without a project shows everyone's leave.
 */
export async function getCalendarEvents(input: {
  from: Date;
  to: Date;
  scope: CalendarScope;
  userId: string;
  projectId: ObjectId | null;
}): Promise<CalendarData> {
  const db = await getDb();
  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  const range = { $gte: input.from, $lte: input.to };

  let projectFilter: ObjectId[] | null = input.projectId ? [input.projectId] : null;
  if (input.scope === 'mine' && !input.projectId) {
    const [withWork, run] = await Promise.all([
      tasks.distinct('projectId', { assigneeId: input.userId, type: { $exists: true } }),
      db
        .collection<ProjectDoc>(COLLECTIONS.projects)
        .distinct('_id', { template: { $exists: true }, scrumMasterIds: input.userId }),
    ]);
    const ids = new Map([...withWork, ...run].map((id) => [id.toHexString(), id]));
    projectFilter = [...ids.values()];
  }

  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find(
      {
        template: { $exists: true },
        status: { $ne: 'archived' },
        ...(projectFilter ? { _id: { $in: projectFilter } } : {}),
      },
      { projection: { projectCode: 1, name: 1, statuses: 1, deadline: 1, status: 1, scrumMasterIds: 1 } },
    )
    .toArray();
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  const activeIds = projects.map((project) => project._id);

  // Whose leave to show: everyone, or the people of the projects shown.
  let leavePeople: string[] | null = null;
  if (projectFilter) {
    const assignees = await tasks.distinct('assigneeId', { projectId: { $in: activeIds }, type: { $exists: true } });
    const ids = new Set<string>(assignees.filter((id): id is string => typeof id === 'string' && id !== ''));
    for (const project of projects) {
      for (const id of project.scrumMasterIds ?? []) ids.add(id);
    }
    if (input.scope === 'mine') ids.add(input.userId);
    leavePeople = [...ids];
  }

  const [dueTasks, sprints, releases, leaves] = await Promise.all([
    tasks
      .find(
        {
          projectId: { $in: activeIds },
          type: { $exists: true },
          dueDate: range,
          ...(input.scope === 'mine' ? { assigneeId: input.userId } : {}),
        },
        { projection: { taskCode: 1, title: 1, type: 1, statusId: 1, dueDate: 1, projectId: 1, assigneeId: 1 } },
      )
      .toArray(),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find(
        {
          projectId: { $in: activeIds },
          // Starts or ends in the range, or runs across all of it.
          $or: [{ startDate: range }, { endDate: range }, { startDate: { $lt: input.from }, endDate: { $gt: input.to } }],
        },
        { projection: { name: 1, startDate: 1, endDate: 1, state: 1, projectId: 1 } },
      )
      .toArray(),
    db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .find(
        { projectId: { $in: activeIds }, targetDate: range },
        { projection: { number: 1, name: 1, targetDate: 1, state: 1, projectId: 1 } },
      )
      .toArray(),
    listLeaves({ from: input.from, to: input.to, personIds: leavePeople }),
  ]);

  // Assignees of due tickets may be outside the people shown (e.g. "My work" lists only yours): look them up too.
  const shownLeaveIds = new Set(leaves.map((leave) => leave.personId));
  const otherAssignees = [
    ...new Set(
      dueTasks.flatMap((task) => (task.assigneeId && !shownLeaveIds.has(task.assigneeId) ? [task.assigneeId] : [])),
    ),
  ];
  const assigneeLeaves = [
    ...leaves,
    ...(leavePeople === null || otherAssignees.length === 0
      ? []
      : await listLeaves({ from: input.from, to: input.to, personIds: otherAssignees })),
  ];
  const onLeave = (personId: string | null | undefined, day: Date) =>
    Boolean(personId) &&
    assigneeLeaves.some(
      (leave) =>
        leave.personId === personId && leave.start.getTime() <= day.getTime() && leave.end.getTime() >= day.getTime(),
    );

  const events: CalendarEvent[] = [];
  for (const task of dueTasks) {
    const project = projectById.get(task.projectId.toHexString());
    if (!project || !task.dueDate) {
      continue;
    }
    const status = project.statuses.find((item) => item.id === task.statusId);
    events.push({
      id: `due:${task._id.toHexString()}`,
      kind: 'due',
      day: isoDay(task.dueDate),
      title: task.title,
      taskCode: task.taskCode,
      taskType: task.type,
      href: `/tasks/${task.taskCode}`,
      projectCode: project.projectCode,
      projectName: project.name,
      done: status?.category === 'done',
      assigneeId: task.assigneeId ?? null,
      assigneeOnLeave: onLeave(task.assigneeId, task.dueDate),
      leaveId: null,
    });
  }
  const inRange = (date: Date | null): date is Date =>
    Boolean(date) && date!.getTime() >= input.from.getTime() && date!.getTime() <= input.to.getTime();
  const sprintSpans: SprintSpan[] = [];
  for (const sprint of sprints) {
    const project = projectById.get(sprint.projectId.toHexString());
    if (!project) {
      continue;
    }
    const href = `/projects/${project.projectCode}/board?sprint=${sprint._id.toHexString()}`;
    if (sprint.startDate && sprint.endDate && sprint.endDate >= sprint.startDate) {
      sprintSpans.push({
        id: sprint._id.toHexString(),
        title: sprint.name,
        projectName: project.name,
        href,
        start: isoDay(sprint.startDate),
        end: isoDay(sprint.endDate),
        done: sprint.state === 'closed',
      });
    }
    const base = {
      title: sprint.name,
      taskCode: null,
      taskType: null,
      href,
      projectCode: project.projectCode,
      projectName: project.name,
      done: sprint.state === 'closed',
      assigneeId: null,
      assigneeOnLeave: false,
      leaveId: null,
    };
    if (inRange(sprint.startDate)) {
      events.push({
        ...base,
        id: `start:${sprint._id.toHexString()}`,
        kind: 'sprint_start',
        day: isoDay(sprint.startDate),
      });
    }
    if (inRange(sprint.endDate)) {
      events.push({ ...base, id: `end:${sprint._id.toHexString()}`, kind: 'sprint_end', day: isoDay(sprint.endDate) });
    }
  }
  for (const release of releases) {
    const project = projectById.get(release.projectId.toHexString());
    if (!project || !release.targetDate) {
      continue;
    }
    events.push({
      id: `release:${release._id.toHexString()}`,
      kind: 'release',
      day: isoDay(release.targetDate),
      title: `R${release.number} ${release.name}`,
      taskCode: null,
      taskType: null,
      href: `/projects/${project.projectCode}/releases/${release.number}`,
      projectCode: project.projectCode,
      projectName: project.name,
      done: release.state === 'released',
      assigneeId: null,
      assigneeOnLeave: false,
      leaveId: null,
    });
  }
  for (const project of projects) {
    if (inRange(project.deadline ?? null)) {
      events.push({
        id: `deadline:${project._id.toHexString()}`,
        kind: 'deadline',
        day: isoDay(project.deadline!),
        title: `${project.name} deadline`,
        taskCode: null,
        taskType: null,
        href: `/projects/${project.projectCode}/settings`,
        projectCode: project.projectCode,
        projectName: project.name,
        done: project.status === 'closed',
        assigneeId: null,
        assigneeOnLeave: false,
        leaveId: null,
      });
    }
  }

  // Leave: one item per day, clipped to the range shown.
  for (const leave of leaves) {
    const first = Math.max(leave.start.getTime(), input.from.getTime());
    const last = Math.min(leave.end.getTime(), input.to.getTime());
    for (let at = first; at <= last; at += DAY_MS) {
      events.push({
        id: `leave:${leave.id}:${at}`,
        kind: 'leave',
        day: isoDay(new Date(at)),
        title: `${leave.personName} · ${LEAVE_TYPE_LABELS[leave.type]}`,
        taskCode: null,
        taskType: null,
        href: `#leave-${leave.id}`,
        projectCode: '',
        projectName: '',
        done: false,
        assigneeId: leave.personId,
        assigneeOnLeave: false,
        leaveId: leave.id,
      });
    }
  }

  // Within a day: deadlines and releases first, then sprint ends and starts, leave, then tickets.
  const order: Record<CalendarEventKind, number> = {
    deadline: 0,
    release: 1,
    sprint_end: 2,
    sprint_start: 3,
    leave: 4,
    due: 5,
  };
  return {
    events: events.sort(
      (a, b) => a.day.localeCompare(b.day) || order[a.kind] - order[b.kind] || a.title.localeCompare(b.title),
    ),
    sprintSpans: sprintSpans.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)),
    leaves,
  };
}
