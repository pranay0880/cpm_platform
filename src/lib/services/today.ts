import 'server-only';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { companyToday } from '@/lib/sprints/next';
import { sprintHealth, type SprintHealthResult } from '@/lib/sprints/health';
import { getSprintReport } from '@/lib/services/sprint-reports';
import { getLeaderboard, getPersonCredits } from '@/lib/services/credits';

const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The buckets of the "Today" chart, in the order they are drawn. A ticket counts in one bucket only. */
export const TODAY_BUCKETS = ['overdue', 'todo', 'ready', 'in_progress', 'in_review', 'done'] as const;
/** Days back that the Done bucket counts completions for. */
export const DONE_WINDOW_DAYS = 30;
export type TodayBucket = (typeof TODAY_BUCKETS)[number];

export interface TodaySummary {
  /** e.g. "Friday 18 Dec", in the company time zone. */
  dateLabel: string;
  greeting: 'Good morning' | 'Good afternoon' | 'Good evening';
  /** Open work items assigned to the user, by bucket (overdue wins over status). */
  buckets: Record<TodayBucket, number>;
  /** Open items only (every bucket except Done). */
  openTotal: number;
  dueToday: number;
  sprint: {
    name: string;
    projectCode: string;
    href: string;
    day: number;
    days: number;
    remainingPoints: number;
    health: SprintHealthResult;
  } | null;
  credits: { thisMonth: number; rank: number | null };
}

/**
 * Which bucket an open ticket belongs to: overdue first (due before today), then by its status. "Ready" and
 * "In review" are matched by status name, since projects name their own statuses; anything else falls back to its
 * category (to do, or in progress).
 */
function bucketOf(statusName: string, category: string, overdue: boolean): TodayBucket {
  if (overdue) return 'overdue';
  const name = statusName.toLowerCase();
  if (name.includes('review')) return 'in_review';
  if (name.includes('ready')) return 'ready';
  return category === 'in_progress' ? 'in_progress' : 'todo';
}

function greetingAt(now: Date): TodaySummary['greeting'] {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: APP_TIME_ZONE }).format(now),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** Everything for the dashboard's "Today" card, for one person. */
export async function getTodaySummary(userId: string, now: Date): Promise<TodaySummary> {
  const db = await getDb();
  const today = companyToday(now, APP_TIME_ZONE);
  const tasks = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find(
      { assigneeId: userId, type: { $exists: true, $ne: 'subtask' } },
      { projection: { projectId: 1, statusId: 1, dueDate: 1, sprintId: 1 } },
    )
    .toArray();
  const projectIds = [...new Map(tasks.map((task) => [task.projectId.toHexString(), task.projectId])).values()];
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find(
      { _id: { $in: projectIds }, status: { $nin: ['archived', 'closed'] } },
      { projection: { projectCode: 1, statuses: 1 } },
    )
    .toArray();
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));

  const buckets = Object.fromEntries(TODAY_BUCKETS.map((bucket) => [bucket, 0])) as Record<TodayBucket, number>;
  let dueToday = 0;
  const openSprintIds = new Set<string>();
  const doneTasks: TaskDoc[] = [];
  for (const task of tasks) {
    const project = projectById.get(task.projectId.toHexString());
    const status = project?.statuses.find((item) => item.id === task.statusId);
    if (!project || !status) {
      continue;
    }
    if (status.category === 'done') {
      doneTasks.push(task);
      continue;
    }
    const due = task.dueDate?.getTime() ?? null;
    if (due !== null && due === today.getTime()) dueToday += 1;
    buckets[bucketOf(status.name, status.category, due !== null && due < today.getTime())] += 1;
    if (task.sprintId) openSprintIds.add(task.sprintId.toHexString());
  }
  const openTotal = TODAY_BUCKETS.reduce((sum, bucket) => (bucket === 'done' ? sum : sum + buckets[bucket]), 0);

  // Done: tickets still Done that were moved into a Done status in the window (as the profile's throughput counts).
  if (doneTasks.length > 0) {
    const events = await db
      .collection<ActivityDoc>(COLLECTIONS.activity)
      .find(
        {
          action: 'task.status_changed',
          entityId: { $in: doneTasks.map((task) => task._id) },
          at: { $gte: new Date(today.getTime() - (DONE_WINDOW_DAYS - 1) * DAY_MS) },
        },
        { projection: { entityId: 1, after: 1 } },
      )
      .toArray();
    const projectOf = new Map(
      doneTasks.map((task) => [task._id.toHexString(), projectById.get(task.projectId.toHexString())]),
    );
    const completed = new Set<string>();
    for (const event of events) {
      const key = event.entityId.toHexString();
      const statusId = event.after?.statusId;
      const category = projectOf.get(key)?.statuses.find((item) => item.id === statusId)?.category;
      if (category === 'done') completed.add(key);
    }
    buckets.done = completed.size;
  }

  // The active sprint the user has the most open work in.
  let sprint: TodaySummary['sprint'] = null;
  if (openSprintIds.size > 0) {
    const active = await db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ state: 'active', projectId: { $in: projects.map((project) => project._id) } })
      .toArray();
    const mine = active
      .map((item) => ({
        item,
        open: tasks.filter((task) => task.sprintId?.equals(item._id)).length,
      }))
      .filter((entry) => openSprintIds.has(entry.item._id.toHexString()))
      .sort((a, b) => b.open - a.open)[0]?.item;
    const project = mine ? projectById.get(mine.projectId.toHexString()) : undefined;
    if (mine && project) {
      const report = await getSprintReport(project.projectCode, mine._id.toHexString());
      const panel = report?.current?.kind === 'burndown' ? report.current : null;
      if (panel) {
        const days = Math.max(1, Math.round((panel.endDate.getTime() - panel.startDate.getTime()) / DAY_MS) + 1);
        const day = Math.min(days, Math.max(1, Math.round((today.getTime() - panel.startDate.getTime()) / DAY_MS) + 1));
        sprint = {
          name: panel.name,
          projectCode: project.projectCode,
          href: `/projects/${project.projectCode}/board?sprint=${panel.id}`,
          day,
          days,
          remainingPoints: panel.remainingPoints,
          health: sprintHealth({
            state: 'active',
            burndown: panel.burndown,
            startPoints: panel.startPoints,
            remainingPoints: panel.remainingPoints,
            overdue: today.getTime() > panel.endDate.getTime(),
          }),
        };
      }
    }
  }

  const [credits, board] = await Promise.all([
    getPersonCredits(userId, 0),
    getLeaderboard({ period: 'month', projectId: null, limit: 500 }),
  ]);

  return {
    dateLabel: new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: APP_TIME_ZONE,
    }).format(now),
    greeting: greetingAt(now),
    buckets,
    openTotal,
    dueToday,
    sprint,
    credits: { thisMonth: credits.thisMonth, rank: board.find((row) => row.personId === userId)?.rank ?? null },
  };
}
