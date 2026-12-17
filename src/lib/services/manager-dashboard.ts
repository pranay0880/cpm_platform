import 'server-only';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ReleaseDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { listActivePeople } from '@/lib/authx/directory';
import { peopleById, type PersonRef } from '@/lib/services/tasks';
import { companyToday } from '@/lib/sprints/next';
import { sprintTimeLeft, type SprintTimeLeft } from '@/lib/sprints/time-left';
import type { StatusCategory, TaskType } from '@/lib/tasks/constants';
import { isAwaitingApproval } from '@/lib/tasks/approval';

const TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Due within this many days (and not done) counts as at risk. */
const AT_RISK_DAYS = 3;
const THROUGHPUT_DAYS = 30;
const LIST_LIMIT = 15;

export type Health = 'green' | 'amber' | 'red' | 'none';

export interface PortfolioRow {
  projectCode: string;
  name: string;
  sprint: {
    id: string;
    name: string;
    timeLeft: SprintTimeLeft | null;
    percentDone: number;
    expectedPercent: number;
  } | null;
  openItems: number;
  overdueItems: number;
  /** Average points completed over the last 3 completed sprints. */
  velocity: number | null;
  health: Health;
  /** Why the dot has its colour, e.g. "Sprint overdue by 2 days". */
  healthReason: string;
}

export interface ReleaseRow {
  projectCode: string;
  number: number;
  name: string;
  state: ReleaseDoc['state'];
  targetDate: Date | null;
  percentDone: number;
  /** How far through its dates the release is (0–100), when it has both. */
  expectedPercent: number | null;
  items: number;
  status: 'overdue' | 'at_risk' | 'on_track' | 'no_dates';
}

export interface DueRow {
  taskCode: string;
  title: string;
  type: TaskType;
  projectCode: string;
  dueDate: Date;
  assignee: PersonRef | null;
  /** Negative when overdue: -2 means two days late. */
  daysLeft: number;
}

export interface OverdueSprintRow {
  projectCode: string;
  sprintId: string;
  name: string;
  daysLate: number;
}

export interface WorkloadRow {
  person: PersonRef;
  openItems: number;
  openPoints: number;
  inProgress: number;
  projects: string[];
  overloaded: boolean;
}

export interface ApprovalRow {
  taskCode: string;
  title: string;
  type: TaskType;
  projectCode: string;
  status: string;
  assignee: PersonRef | null;
  waitingSince: Date;
}

export interface ThroughputDay {
  label: string;
  completedPoints: number;
  startedPoints: number;
  totalCompleted: number;
  totalStarted: number;
}

export interface ManagerDashboard {
  portfolio: PortfolioRow[];
  releases: ReleaseRow[];
  overdue: DueRow[];
  atRisk: DueRow[];
  overdueTotal: number;
  overdueSprints: OverdueSprintRow[];
  workload: WorkloadRow[];
  /** Active people with no open tickets anywhere (the closest thing to a bench until allocation exists). */
  withoutWork: PersonRef[];
  overloadThreshold: number;
  throughput: { days: ThroughputDay[]; completedItems: number; completedPoints: number; startedItems: number };
  approvals: ApprovalRow[];
  /** Statuses marked "requires approval" across the projects; 0 means approvals aren't set up anywhere. */
  approvalStatuses: number;
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** How far `today` is through [start, end] as 0–100, counting whole calendar days. */
function elapsedPercent(start: Date | null, end: Date | null, today: Date): number | null {
  if (!start || !end || end.getTime() <= start.getTime()) {
    return null;
  }
  const total = (end.getTime() - start.getTime()) / DAY_MS + 1;
  const done = (today.getTime() - start.getTime()) / DAY_MS + 1;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/** Everything the Manager dashboard shows, across every active project. */
export async function getManagerDashboard(now: Date): Promise<ManagerDashboard> {
  const db = await getDb();
  const today = companyToday(now, TIME_ZONE);
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ status: { $nin: ['archived', 'closed'] } }, { projection: { projectCode: 1, name: 1, statuses: 1 } })
    .sort({ projectNumber: 1 })
    .toArray();
  const projectIds = projects.map((project) => project._id);
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  const codeOf = (id: ObjectId) => projectById.get(id.toHexString())?.projectCode ?? '';
  const statusOf = (task: Pick<TaskDoc, 'projectId' | 'statusId'>) =>
    projectById.get(task.projectId.toHexString())?.statuses.find((status) => status.id === task.statusId);
  const categoryOf = (task: Pick<TaskDoc, 'projectId' | 'statusId'>): StatusCategory =>
    statusOf(task)?.category ?? 'todo';

  const throughputStart = new Date(today.getTime() - (THROUGHPUT_DAYS - 1) * DAY_MS);
  const [tasks, sprints, releases, people] = await Promise.all([
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { projectId: { $in: projectIds }, type: { $ne: 'epic' } },
        {
          projection: {
            taskCode: 1,
            title: 1,
            type: 1,
            projectId: 1,
            statusId: 1,
            assigneeId: 1,
            storyPoints: 1,
            dueDate: 1,
            sprintId: 1,
            releaseId: 1,
            approval: 1,
            updatedAt: 1,
          },
        },
      )
      .toArray(),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ projectId: { $in: projectIds }, state: { $in: ['active', 'closed'] } })
      .toArray(),
    db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .find({ projectId: { $in: projectIds }, state: { $ne: 'released' } })
      .toArray(),
    listActivePeople(),
  ]);
  const statusEvents = await db
    .collection<ActivityDoc>(COLLECTIONS.activity)
    .find({
      action: 'task.status_changed',
      projectId: { $in: projectIds },
      at: { $gte: new Date(throughputStart.getTime() - DAY_MS) },
    })
    .sort({ at: 1 })
    .toArray();

  const workItems = tasks.filter((task) => task.type !== 'subtask');
  const open = tasks.filter((task) => categoryOf(task) !== 'done');
  const points = (list: TaskDoc[]) => list.reduce((sum, task) => sum + (task.storyPoints ?? 0), 0);
  const daysUntil = (date: Date) => Math.round((date.getTime() - today.getTime()) / DAY_MS);

  // --- Overdue and at risk -------------------------------------------------------------------------------------
  const withDue = open.filter((task): task is TaskDoc & { dueDate: Date } => task.dueDate instanceof Date);
  const overdueTasks = withDue.filter((task) => daysUntil(task.dueDate) < 0).sort((a, b) => +a.dueDate - +b.dueDate);
  const atRiskTasks = withDue
    .filter((task) => daysUntil(task.dueDate) >= 0 && daysUntil(task.dueDate) <= AT_RISK_DAYS)
    .sort((a, b) => +a.dueDate - +b.dueDate);
  const activeSprints = sprints.filter((sprint) => sprint.state === 'active');
  const overdueSprints = activeSprints
    .filter((sprint) => sprint.endDate && daysUntil(sprint.endDate) < 0)
    .map((sprint) => ({
      projectCode: codeOf(sprint.projectId),
      sprintId: sprint._id.toHexString(),
      name: sprint.name,
      daysLate: -daysUntil(sprint.endDate as Date),
    }));

  // --- Portfolio ------------------------------------------------------------------------------------------------
  const portfolio: PortfolioRow[] = projects.map((project) => {
    const key = project._id.toHexString();
    const projectOpen = open.filter((task) => task.projectId.equals(project._id) && task.type !== 'subtask');
    const overdueItems = overdueTasks.filter((task) => task.projectId.equals(project._id)).length;
    const closed = sprints
      .filter((sprint) => sprint.projectId.toHexString() === key && sprint.state === 'closed')
      .sort((a, b) => +(b.completedAt ?? b.updatedAt) - +(a.completedAt ?? a.updatedAt))
      .slice(0, 3);
    const velocity = closed.length
      ? Math.round((closed.reduce((sum, sprint) => sum + (sprint.completedPoints ?? 0), 0) / closed.length) * 10) / 10
      : null;
    const sprint = activeSprints.find((item) => item.projectId.equals(project._id));
    let row: PortfolioRow['sprint'] = null;
    let health: Health = 'none';
    let healthReason = 'No active sprint';
    if (sprint) {
      const inSprint = workItems.filter((task) => task.sprintId?.equals(sprint._id));
      const done = inSprint.filter((task) => categoryOf(task) === 'done');
      const percentDone = percent(points(done), points(inSprint)) || percent(done.length, inSprint.length);
      const expectedPercent = elapsedPercent(sprint.startDate, sprint.endDate, today) ?? 0;
      const timeLeft = sprintTimeLeft(sprint, now, TIME_ZONE);
      row = { id: sprint._id.toHexString(), name: sprint.name, timeLeft, percentDone, expectedPercent };
      const behind = expectedPercent - percentDone;
      if (timeLeft?.tone === 'overdue') {
        health = 'red';
        healthReason = `Sprint ${timeLeft.label.toLowerCase()}`;
      } else if (overdueItems >= 3 || behind > 30) {
        health = 'red';
        healthReason = overdueItems >= 3 ? `${overdueItems} overdue items` : `${behind}% behind the sprint’s pace`;
      } else if (overdueItems > 0 || behind > 15) {
        health = 'amber';
        healthReason =
          overdueItems > 0
            ? `${overdueItems} overdue ${overdueItems === 1 ? 'item' : 'items'}`
            : `${behind}% behind the sprint’s pace`;
      } else {
        health = 'green';
        healthReason = 'On pace';
      }
    }
    return {
      projectCode: project.projectCode,
      name: project.name,
      sprint: row,
      openItems: projectOpen.length,
      overdueItems,
      velocity,
      health,
      healthReason,
    };
  });

  // --- Releases -------------------------------------------------------------------------------------------------
  const releaseRows: ReleaseRow[] = releases
    .map((release) => {
      const items = workItems.filter((task) => task.releaseId?.equals(release._id));
      const done = items.filter((task) => categoryOf(task) === 'done');
      const percentDone = percent(points(done), points(items)) || percent(done.length, items.length);
      const expectedPercent = elapsedPercent(release.startDate, release.targetDate, today);
      const status: ReleaseRow['status'] = !release.targetDate
        ? 'no_dates'
        : daysUntil(release.targetDate) < 0 && percentDone < 100
          ? 'overdue'
          : expectedPercent !== null && expectedPercent - percentDone > 20
            ? 'at_risk'
            : 'on_track';
      return {
        projectCode: codeOf(release.projectId),
        number: release.number,
        name: release.name,
        state: release.state,
        targetDate: release.targetDate,
        percentDone,
        expectedPercent,
        items: items.length,
        status,
      };
    })
    .sort((a, b) => (a.targetDate?.getTime() ?? Infinity) - (b.targetDate?.getTime() ?? Infinity));

  // --- Workload -------------------------------------------------------------------------------------------------
  const load = new Map<string, { openItems: number; openPoints: number; inProgress: number; projects: Set<string> }>();
  for (const task of open) {
    if (!task.assigneeId) {
      continue;
    }
    const row = load.get(task.assigneeId) ?? { openItems: 0, openPoints: 0, inProgress: 0, projects: new Set() };
    row.openItems += 1;
    if (task.type !== 'subtask') {
      row.openPoints += task.storyPoints ?? 0;
    }
    if (categoryOf(task) === 'in_progress') {
      row.inProgress += 1;
    }
    row.projects.add(codeOf(task.projectId));
    load.set(task.assigneeId, row);
  }
  const loaded = [...load.values()];
  const averagePoints = loaded.length ? loaded.reduce((sum, row) => sum + row.openPoints, 0) / loaded.length : 0;
  // Overloaded: well above the team's average, and at least a sprint's worth for one person.
  const overloadThreshold = Math.max(13, Math.round(averagePoints * 1.5));

  // --- Throughput -----------------------------------------------------------------------------------------------
  const taskById = new Map(tasks.map((task) => [task._id.toHexString(), task]));
  const days: ThroughputDay[] = Array.from({ length: THROUGHPUT_DAYS }, (_, index) => {
    const day = new Date(throughputStart.getTime() + index * DAY_MS);
    return { label: dayLabel.format(day), completedPoints: 0, startedPoints: 0, totalCompleted: 0, totalStarted: 0 };
  });
  const dayIndex = (at: Date) =>
    Math.round((companyToday(at, TIME_ZONE).getTime() - throughputStart.getTime()) / DAY_MS);
  const lastDone = new Map<string, Date>();
  const started = new Set<string>();
  let startedItems = 0;
  for (const event of statusEvents) {
    const task = taskById.get(event.entityId.toHexString());
    if (!task || task.type === 'subtask') {
      continue;
    }
    const category = projectById
      .get(task.projectId.toHexString())
      ?.statuses.find((status) => status.id === event.after?.statusId)?.category;
    const key = task._id.toHexString();
    if (category === 'done') {
      lastDone.set(key, event.at);
    } else if (category === 'in_progress' && !started.has(key)) {
      const index = dayIndex(event.at);
      if (days[index]) {
        started.add(key);
        startedItems += 1;
        days[index].startedPoints += task.storyPoints ?? 0;
      }
    }
  }
  let completedItems = 0;
  for (const [key, at] of lastDone) {
    const task = taskById.get(key);
    const index = dayIndex(at);
    if (task && categoryOf(task) === 'done' && days[index]) {
      completedItems += 1;
      days[index].completedPoints += task.storyPoints ?? 0;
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

  // --- Approvals ------------------------------------------------------------------------------------------------
  const approvalStatuses = projects.reduce(
    (sum, project) => sum + project.statuses.filter((status) => status.requiresApproval).length,
    0,
  );
  const waiting = workItems
    .filter((task) => isAwaitingApproval(task, projectById.get(task.projectId.toHexString())?.statuses ?? []))
    .map((task) => ({
      task,
      since: task.approval?.state === 'pending' && task.approval.statusId === task.statusId
        ? task.approval.requestedAt
        : task.updatedAt,
    }))
    .sort((a, b) => +a.since - +b.since);

  // --- People ---------------------------------------------------------------------------------------------------
  const refs = await peopleById([...open.map((task) => task.assigneeId), ...people.map((person) => person.id)]);
  const personOf = (id: string | null) => (id ? (refs.get(id) ?? null) : null);
  const dueRow = (task: TaskDoc & { dueDate: Date }): DueRow => ({
    taskCode: task.taskCode,
    title: task.title,
    type: task.type,
    projectCode: codeOf(task.projectId),
    dueDate: task.dueDate,
    assignee: personOf(task.assigneeId),
    daysLeft: daysUntil(task.dueDate),
  });

  return {
    portfolio,
    releases: releaseRows,
    overdue: overdueTasks.slice(0, LIST_LIMIT).map(dueRow),
    atRisk: atRiskTasks.slice(0, LIST_LIMIT).map(dueRow),
    overdueTotal: overdueTasks.length,
    overdueSprints,
    workload: [...load.entries()]
      .map(([id, row]) => ({
        person: personOf(id) ?? { id, name: 'Former user' },
        openItems: row.openItems,
        openPoints: row.openPoints,
        inProgress: row.inProgress,
        projects: [...row.projects].sort(),
        overloaded: row.openPoints >= overloadThreshold,
      }))
      .sort((a, b) => b.openPoints - a.openPoints || b.openItems - a.openItems),
    withoutWork: people
      .filter((person) => !load.has(person.id) && (person.role === 'employee' || person.role === 'team_lead'))
      .map((person) => personOf(person.id) ?? { id: person.id, name: person.name })
      .sort((a, b) => a.name.localeCompare(b.name)),
    overloadThreshold,
    throughput: { days, completedItems, completedPoints: totalCompleted, startedItems },
    approvals: waiting.slice(0, LIST_LIMIT).map(({ task, since }) => ({
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      projectCode: codeOf(task.projectId),
      status: statusOf(task)?.name ?? '',
      assignee: personOf(task.assigneeId),
      waitingSince: since,
    })),
    approvalStatuses,
  };
}
