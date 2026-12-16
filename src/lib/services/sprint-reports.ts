import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const VELOCITY_SPRINTS = 6;
const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
/** Burndown days are capped so a badly dated sprint can't produce a huge chart. */
const MAX_DAYS = 60;

export interface BurndownPoint {
  /** yyyy-mm-dd; the first point is the sprint's start, the rest are the end of each day. */
  day: string;
  label: string;
  /** Points still open at that moment; null for days that haven't happened yet. */
  remaining: number | null;
  /** The straight line from the starting scope to zero. */
  ideal: number;
}

export interface VelocityBar {
  sprintId: string;
  name: string;
  /** Points in the sprint when it started; null for sprints started before this was recorded. */
  committed: number | null;
  completed: number;
  /** The active sprint: completed so far, not counted in the average. */
  inProgress?: boolean;
}

/** One sprint's burndown and totals (active or completed sprints). */
export interface SprintBurndown {
  kind: 'burndown';
  id: string;
  name: string;
  state: SprintDoc['state'];
  goal: string;
  startDate: Date;
  endDate: Date;
  burndown: BurndownPoint[];
  /** Points at the start and now (or at completion). */
  startPoints: number;
  remainingPoints: number;
  completedPoints: number;
  addedPoints: number;
}

/** A sprint that hasn't started: no burndown yet, just what is planned into it. */
export interface PlannedSprint {
  kind: 'planned';
  id: string;
  name: string;
  state: 'planned';
  goal: string;
  startDate: Date | null;
  endDate: Date | null;
  items: number;
  points: number;
}

export type SprintPanel = SprintBurndown | PlannedSprint;

export interface SprintReport {
  project: { projectCode: string; name: string };
  /** Every open or completed sprint: active, then planned (soonest first), then completed (newest first). */
  sprints: { id: string; name: string; state: SprintDoc['state'] }[];
  /** The sprint in focus: the one picked, else the active sprint, else the next planned one, else the latest completed. */
  current: SprintPanel | null;
  /** The last completed sprint before `current`, shown next to it for comparison. */
  previous: SprintBurndown | null;
  /** Oldest to newest; an active sprint comes last as a "so far" bar. */
  velocity: VelocityBar[];
  /** Over completed sprints only. */
  averageVelocity: number | null;
}

/** UTC offset (ms) of the company time zone at `at`. */
function zoneOffset(at: Date): number {
  const zone = process.env.APP_TIME_ZONE ?? DEFAULT_TIME_ZONE;
  const local = new Date(at.toLocaleString('en-US', { timeZone: zone }));
  const utc = new Date(at.toLocaleString('en-US', { timeZone: 'UTC' }));
  return local.getTime() - utc.getTime();
}

/** Midnight at the start of calendar day `day` (yyyy-mm-dd) in the company time zone. */
function startOfDay(day: string): Date {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  return new Date(utcMidnight.getTime() - zoneOffset(utcMidnight));
}

const dayLabel = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });

const idString = (value: unknown): string | null =>
  value instanceof ObjectId ? value.toHexString() : typeof value === 'string' ? value : null;

/**
 * Rebuilds each task's sprint membership and status at any moment from the activity log
 * (task.sprint_changed and task.status_changed), so scope added or removed mid-sprint counts.
 * Story points are today's values.
 */
function timeline(
  task: Pick<TaskDoc, '_id' | 'sprintId' | 'statusId' | 'createdAt'>,
  events: ActivityDoc[],
  sprintId: string,
) {
  const sprintEvents = events.filter((event) => event.action === 'task.sprint_changed');
  const statusEvents = events.filter((event) => event.action === 'task.status_changed');
  const valueAt = (list: ActivityDoc[], field: string, current: string | null, at: Date): string | null => {
    let value: string | null = list.length > 0 ? idString(list[0]?.before?.[field]) : current;
    for (const event of list) {
      if (event.at > at) {
        break;
      }
      value = idString(event.after?.[field]);
    }
    return value;
  };
  return {
    inSprint: (at: Date) =>
      at >= task.createdAt && valueAt(sprintEvents, 'sprintId', idString(task.sprintId), at) === sprintId,
    statusAt: (at: Date) => valueAt(statusEvents, 'statusId', task.statusId, at),
  };
}

const finishedAt = (sprint: SprintDoc) => (sprint.completedAt ?? sprint.endDate ?? sprint.updatedAt).getTime();

/** Burndowns for the current and previous sprint, and the project's velocity. */
export async function getSprintReport(projectCode: string, sprintParam: string | null): Promise<SprintReport | null> {
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } });
  if (!project) {
    return null;
  }

  const sprints = await db
    .collection<SprintDoc>(COLLECTIONS.sprints)
    .find({ projectId: project._id, state: { $in: ['active', 'planned', 'closed'] } })
    .toArray();
  const active = sprints.filter((sprint) => sprint.state === 'active');
  const planned = sprints
    .filter((sprint) => sprint.state === 'planned')
    .sort((a, b) => (a.startDate?.getTime() ?? Infinity) - (b.startDate?.getTime() ?? Infinity) || a.number - b.number);
  // Completed sprints, newest first.
  const closed = sprints.filter((sprint) => sprint.state === 'closed').sort((a, b) => finishedAt(b) - finishedAt(a));
  const ordered = [...active, ...planned, ...closed];

  const doneIds = new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id));
  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  const donePointsIn = async (sprint: SprintDoc) => {
    const done = await tasks
      .find(
        { sprintId: sprint._id, type: { $nin: ['epic', 'subtask'] }, statusId: { $in: [...doneIds] } },
        { projection: { storyPoints: 1 } },
      )
      .toArray();
    return done.reduce((total, task) => total + (task.storyPoints ?? 0), 0);
  };

  // Velocity: the latest completed sprints (oldest first), then the active sprint so far.
  const completedBars: VelocityBar[] = await Promise.all(
    closed
      .slice(0, VELOCITY_SPRINTS)
      .reverse()
      .map(async (sprint) => ({
        sprintId: sprint._id.toHexString(),
        name: sprint.name,
        committed: sprint.committedPoints ?? null,
        // Closed before completion was recorded: count done work still in the sprint.
        completed: sprint.completedPoints ?? (await donePointsIn(sprint)),
      })),
  );
  const activeBars: VelocityBar[] = await Promise.all(
    active.map(async (sprint) => ({
      sprintId: sprint._id.toHexString(),
      name: `${sprint.name} (so far)`,
      committed: sprint.committedPoints ?? null,
      completed: await donePointsIn(sprint),
      inProgress: true,
    })),
  );
  const averageVelocity =
    completedBars.length > 0
      ? Math.round(completedBars.reduce((total, bar) => total + bar.completed, 0) / completedBars.length)
      : null;

  const picked = sprintParam && ObjectId.isValid(sprintParam) ? ordered.find((s) => s._id.equals(sprintParam)) : null;
  const chosen = picked ?? active[0] ?? planned[0] ?? closed[0] ?? null;
  // The previous sprint: the last one completed before the chosen sprint (any completed one, if it isn't).
  const previousSprint = chosen
    ? chosen.state === 'closed'
      ? (closed.find((sprint) => finishedAt(sprint) < finishedAt(chosen)) ?? null)
      : (closed[0] ?? null)
    : null;

  return {
    project: { projectCode: project.projectCode, name: project.name },
    sprints: ordered.map((sprint) => ({ id: sprint._id.toHexString(), name: sprint.name, state: sprint.state })),
    current: chosen ? await panelFor(chosen, doneIds) : null,
    previous: previousSprint ? await burndownFor(previousSprint, doneIds) : null,
    velocity: [...completedBars, ...activeBars],
    averageVelocity,
  };
}

async function panelFor(sprint: SprintDoc, doneIds: Set<string>): Promise<SprintPanel> {
  if (sprint.state !== 'planned') {
    return burndownFor(sprint, doneIds);
  }
  const items = await (
    await getDb()
  )
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find({ sprintId: sprint._id, type: { $nin: ['epic', 'subtask'] } }, { projection: { storyPoints: 1 } })
    .toArray();
  return {
    kind: 'planned',
    id: sprint._id.toHexString(),
    name: sprint.name,
    state: 'planned',
    goal: sprint.goal,
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    items: items.length,
    points: items.reduce((total, task) => total + (task.storyPoints ?? 0), 0),
  };
}

async function burndownFor(sprint: SprintDoc, doneIds: Set<string>): Promise<SprintBurndown> {
  const db = await getDb();
  const sprintId = sprint._id.toHexString();
  const start = sprint.startDate ?? sprint.startedAt ?? sprint.createdAt;
  const end = sprint.endDate ?? new Date(start.getTime() + 13 * DAY_MS);

  // Every work item that was ever in this sprint: there now, or moved in or out of it.
  const activity = db.collection<ActivityDoc>(COLLECTIONS.activity);
  const movedIds = await activity.distinct('entityId', {
    action: 'task.sprint_changed',
    $or: [{ 'before.sprintId': sprint._id }, { 'after.sprintId': sprint._id }],
  });
  const tasks = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find(
      { $or: [{ sprintId: sprint._id }, { _id: { $in: movedIds } }], type: { $nin: ['epic', 'subtask'] } },
      { projection: { sprintId: 1, statusId: 1, storyPoints: 1, createdAt: 1 } },
    )
    .toArray();
  const events = await activity
    .find({
      entityType: 'task',
      entityId: { $in: tasks.map((task) => task._id) },
      action: { $in: ['task.sprint_changed', 'task.status_changed'] },
    })
    .sort({ at: 1 })
    .toArray();
  const eventsByTask = new Map<string, ActivityDoc[]>();
  for (const event of events) {
    const key = event.entityId.toHexString();
    eventsByTask.set(key, [...(eventsByTask.get(key) ?? []), event]);
  }
  const timelines = tasks.map((task) => ({
    points: task.storyPoints ?? 0,
    ...timeline(task, eventsByTask.get(task._id.toHexString()) ?? [], sprintId),
  }));
  const scopeAt = (at: Date) => timelines.filter((item) => item.inSprint(at));
  const remainingAt = (at: Date) =>
    scopeAt(at)
      .filter((item) => !doneIds.has(item.statusAt(at) ?? ''))
      .reduce((total, item) => total + item.points, 0);

  // Moments: the start, then the end of each calendar day. Future days have no actual value.
  const firstDay = start.toISOString().slice(0, 10);
  const lastDay = end.toISOString().slice(0, 10);
  const days: string[] = [];
  for (let at = new Date(`${firstDay}T00:00:00Z`); days.length < MAX_DAYS; at = new Date(at.getTime() + DAY_MS)) {
    const day = at.toISOString().slice(0, 10);
    days.push(day);
    if (day >= lastDay) {
      break;
    }
  }
  const now = new Date();
  // Completing a sprint moves unfinished work out at the same instant: measure just before that.
  const cutoff = sprint.state === 'closed' && sprint.completedAt ? new Date(sprint.completedAt.getTime() - 1) : now;
  // The starting scope is measured when "Start sprint" was pressed (or the start date's midnight, if
  // later). Sprints started before that was recorded count work added on their first day as scope.
  const firstMidnight = startOfDay(firstDay);
  const startMoment = sprint.startedAt
    ? sprint.startedAt > firstMidnight
      ? sprint.startedAt
      : firstMidnight
    : new Date(firstMidnight.getTime() + DAY_MS);
  const startPoints = remainingAt(startMoment > cutoff ? cutoff : startMoment);

  const moments = [
    { day: firstDay, label: 'Start', at: startMoment },
    ...days.map((day) => ({
      day,
      label: dayLabel.format(new Date(`${day}T00:00:00Z`)),
      at: new Date(startOfDay(day).getTime() + DAY_MS),
    })),
  ];
  const steps = moments.length - 1;
  const burndown = moments.map((moment, index) => {
    const reached = moment.at <= cutoff;
    // The day in progress shows the value right now.
    const previous = moments[index - 1];
    const isToday = !reached && previous !== undefined && previous.at <= cutoff;
    return {
      day: moment.day,
      label: moment.label,
      remaining: reached ? remainingAt(moment.at) : isToday ? remainingAt(cutoff) : null,
      ideal: Math.round(startPoints * (1 - index / steps) * 10) / 10,
    };
  });

  const scopeNow = scopeAt(cutoff);
  const remainingPoints = remainingAt(cutoff);
  const scopePoints = scopeNow.reduce((total, item) => total + item.points, 0);
  const startScope = scopeAt(startMoment).reduce((total, item) => total + item.points, 0);

  return {
    kind: 'burndown',
    id: sprintId,
    name: sprint.name,
    state: sprint.state,
    goal: sprint.goal,
    startDate: start,
    endDate: end,
    burndown,
    startPoints,
    remainingPoints,
    completedPoints: scopePoints - remainingPoints,
    addedPoints: Math.max(0, scopePoints - startScope),
  };
}
