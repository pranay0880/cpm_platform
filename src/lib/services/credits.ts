import 'server-only';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type {
  ActivityDoc,
  CreditDoc,
  CreditSettingsDoc,
  ProjectDoc,
  ReleaseDoc,
  SprintDoc,
  TaskBlocker,
  TaskDoc,
} from '@/lib/db/types';
import { findPeople, type Person } from '@/lib/authx/directory';
import { companyToday } from '@/lib/sprints/next';
import {
  CLOSE_RULES,
  CREDIT_RULE_BY_ID,
  CREDIT_RULES,
  DEFAULT_BLOCKER_SLA_HOURS,
  type CreditRuleId,
} from '@/lib/credits/rules';

const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const HOUR_MS = 60 * 60 * 1000;
/** Ticket types that earn ticket credits; epics and sub-tasks don't. */
const WORK_ITEM_TYPES = new Set(['story', 'bug', 'spike', 'task']);

/** The company calendar day of `at`, as midnight UTC: how due dates and sprint dates are stored. */
const dayOf = (at: Date) => companyToday(at, APP_TIME_ZONE).getTime();

// ---------- Settings ----------

export interface CreditSettings {
  values: Record<CreditRuleId, number>;
  blockerSlaHours: number;
  updatedBy: string | null;
  updatedAt: Date | null;
}

export async function getCreditSettings(): Promise<CreditSettings> {
  const saved = await (await getDb()).collection<CreditSettingsDoc>(COLLECTIONS.settings).findOne({ _id: 'credits' });
  const values = Object.fromEntries(
    CREDIT_RULES.map((rule) => [rule.id, saved?.values?.[rule.id] ?? rule.defaultPoints]),
  ) as Record<CreditRuleId, number>;
  return {
    values,
    blockerSlaHours: saved?.blockerSlaHours ?? DEFAULT_BLOCKER_SLA_HOURS,
    updatedBy: saved?.updatedBy ?? null,
    updatedAt: saved?.updatedAt ?? null,
  };
}

export async function saveCreditSettings(input: {
  actorId: string;
  values: Record<CreditRuleId, number>;
  blockerSlaHours: number;
}): Promise<void> {
  await (await getDb()).collection<CreditSettingsDoc>(COLLECTIONS.settings).updateOne(
    { _id: 'credits' },
    {
      $set: {
        values: input.values,
        blockerSlaHours: input.blockerSlaHours,
        updatedBy: input.actorId,
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
}

/** True once a blocker has been open longer than the SLA. */
export function isBlockerOverdue(since: Date, slaHours: number, now: Date = new Date()): boolean {
  return now.getTime() - since.getTime() > slaHours * HOUR_MS;
}

// ---------- Awarding ----------

interface Award {
  personId: string;
  ruleId: CreditRuleId;
  /** Multiplier, e.g. story points. Default 1. */
  units?: number;
  projectId: ObjectId;
  taskId?: ObjectId;
  sprintId?: ObjectId;
  sourceKey: string;
  subject: string;
  href: string | null;
}

/**
 * Saves awards at today's rule values. Each `sourceKey` is paid at most once, so running the same award
 * again (a retry, a double click) changes nothing. Inactive rules and zero-point awards are skipped.
 */
async function award(awards: Award[], at: Date): Promise<number> {
  if (awards.length === 0) {
    return 0;
  }
  const { values } = await getCreditSettings();
  const docs = awards.flatMap((item): Omit<CreditDoc, '_id'>[] => {
    const rule = CREDIT_RULE_BY_ID.get(item.ruleId);
    const points = (values[item.ruleId] ?? 0) * (item.units ?? 1);
    if (!rule || rule.inactiveReason || points <= 0 || !item.personId) {
      return [];
    }
    return [
      {
        personId: item.personId,
        ruleId: item.ruleId,
        points,
        projectId: item.projectId,
        ...(item.taskId ? { taskId: item.taskId } : {}),
        ...(item.sprintId ? { sprintId: item.sprintId } : {}),
        sourceKey: item.sourceKey,
        subject: item.subject,
        href: item.href,
        at,
      },
    ];
  });
  if (docs.length === 0) {
    return 0;
  }
  const result = await (await getDb()).collection<Omit<CreditDoc, '_id'>>(COLLECTIONS.credits).bulkWrite(
    docs.map((doc) => ({
      updateOne: { filter: { sourceKey: doc.sourceKey }, update: { $setOnInsert: doc }, upsert: true },
    })),
    { ordered: false },
  );
  return result.upsertedCount;
}

/**
 * Runs an award without ever failing the change that earned it: credits are a bonus, so an error is
 * logged and the user's action still succeeds.
 */
export async function safelyAward(label: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (cause) {
    console.error(`Credits not awarded (${label})`, cause);
  }
}

/** Who earns team and project credits: the project's Scrum Masters, or the acting Manager when it has none. */
function teamRecipients(project: Pick<ProjectDoc, 'scrumMasterIds'>, actorId: string, includeActor = false): string[] {
  const listed = project.scrumMasterIds ?? [];
  if (listed.length === 0) {
    return [actorId];
  }
  return [...new Set(includeActor ? [...listed, actorId] : listed)];
}

const taskHref = (task: Pick<TaskDoc, 'taskCode'>) => `/tasks/${task.taskCode}`;

/**
 * A ticket moved into Done: story points, within sprint, ahead of its due date, critical bug. Paid to the
 * assignee. Taken back by revokeTicketCredits if the ticket is reopened, and paid again when it closes again.
 */
export async function awardTicketClosed(
  task: Pick<
    TaskDoc,
    '_id' | 'taskCode' | 'type' | 'assigneeId' | 'storyPoints' | 'sprintId' | 'dueDate' | 'priority' | 'projectId'
  >,
  closedAt: Date,
): Promise<void> {
  if (!task.assigneeId || !WORK_ITEM_TYPES.has(task.type)) {
    return;
  }
  const sprint = task.sprintId
    ? await (
        await getDb()
      )
        .collection<SprintDoc>(COLLECTIONS.sprints)
        .findOne({ _id: task.sprintId }, { projection: { state: 1, endDate: 1 } })
    : null;
  const closedDay = dayOf(closedAt);
  const base = {
    personId: task.assigneeId,
    projectId: task.projectId,
    taskId: task._id,
    subject: task.taskCode,
    href: taskHref(task),
  };
  const key = (rule: CreditRuleId) => `close:${task._id.toHexString()}:${rule}`;
  const awards: Award[] = [];
  if ((task.storyPoints ?? 0) > 0) {
    awards.push({ ...base, ruleId: 'story_point', units: task.storyPoints ?? 0, sourceKey: key('story_point') });
  }
  if (sprint?.state === 'active' && (!sprint.endDate || closedDay <= sprint.endDate.getTime())) {
    awards.push({ ...base, ruleId: 'within_sprint', sourceKey: key('within_sprint') });
  }
  if (task.dueDate && closedDay < task.dueDate.getTime()) {
    awards.push({ ...base, ruleId: 'ahead_of_deadline', sourceKey: key('ahead_of_deadline') });
  }
  if (task.type === 'bug' && task.priority === 'urgent') {
    awards.push({ ...base, ruleId: 'critical_bug', sourceKey: key('critical_bug') });
  }
  await award(awards, closedAt);
}

/** A ticket moved out of Done: the credits for closing it are taken back. */
export async function revokeTicketCredits(taskId: ObjectId): Promise<void> {
  await (
    await getDb()
  )
    .collection<CreditDoc>(COLLECTIONS.credits)
    .deleteMany({ taskId, ruleId: { $in: [...CLOSE_RULES] } });
}

/**
 * Status change hook: closing pays the close credits, reopening takes them back. `doneIds` are the project's
 * Done-category status ids.
 */
export async function creditStatusChange(input: {
  task: Parameters<typeof awardTicketClosed>[0];
  fromStatusId: string;
  toStatusId: string;
  doneIds: Set<string>;
  at: Date;
}): Promise<void> {
  const wasDone = input.doneIds.has(input.fromStatusId);
  const isDone = input.doneIds.has(input.toStatusId);
  if (!wasDone && isDone) {
    await awardTicketClosed(input.task, input.at);
  } else if (wasDone && !isDone) {
    await revokeTicketCredits(input.task._id);
  }
}

/** "Start sprint": planning on time when it starts on or before its planned start date. */
export async function awardSprintStarted(input: {
  project: Pick<ProjectDoc, '_id' | 'projectCode' | 'scrumMasterIds'>;
  sprint: Pick<SprintDoc, '_id' | 'name' | 'startDate'>;
  actorId: string;
  at: Date;
}): Promise<void> {
  const { project, sprint } = input;
  if (!sprint.startDate || dayOf(input.at) > sprint.startDate.getTime()) {
    return;
  }
  await award(
    teamRecipients(project, input.actorId).map((personId) => ({
      personId,
      ruleId: 'planning_on_time' as const,
      projectId: project._id,
      sprintId: sprint._id,
      sourceKey: `sprint:${sprint._id.toHexString()}:planning_on_time:${personId}`,
      subject: sprint.name,
      href: `/projects/${project.projectCode}/reports?sprint=${sprint._id.toHexString()}`,
    })),
    input.at,
  );
}

/**
 * "Complete sprint": QA pass for each closed ticket never reopened (to its assignee), and the team credits
 * (on time, zero spillover, goal achieved, retrospective done) to whoever runs the project.
 */
export async function awardSprintCompleted(input: {
  project: Pick<ProjectDoc, '_id' | 'projectCode' | 'scrumMasterIds'>;
  sprint: Pick<SprintDoc, '_id' | 'name' | 'goal' | 'endDate'>;
  actorId: string;
  at: Date;
  doneItems: Pick<TaskDoc, '_id' | 'taskCode' | 'assigneeId' | 'type'>[];
  unfinishedCount: number;
  doneIds: Set<string>;
  goalAchieved: boolean;
  retroDone: boolean;
}): Promise<void> {
  const { project, sprint, at } = input;
  const db = await getDb();
  const sprintKey = sprint._id.toHexString();
  const href = `/projects/${project.projectCode}/reports?sprint=${sprintKey}`;
  const awards: Award[] = [];

  const items = input.doneItems.filter((task) => task.assigneeId && WORK_ITEM_TYPES.has(task.type));
  if (items.length > 0) {
    const done = [...input.doneIds];
    const reopened = new Set(
      (
        await db.collection<ActivityDoc>(COLLECTIONS.activity).distinct('entityId', {
          action: 'task.status_changed',
          entityId: { $in: items.map((task) => task._id) },
          'before.statusId': { $in: done },
          'after.statusId': { $nin: done },
        })
      ).map((id) => id.toHexString()),
    );
    for (const task of items) {
      if (!reopened.has(task._id.toHexString())) {
        awards.push({
          personId: task.assigneeId ?? '',
          ruleId: 'qa_pass',
          projectId: project._id,
          taskId: task._id,
          sprintId: sprint._id,
          sourceKey: `qa:${task._id.toHexString()}:${sprintKey}`,
          subject: task.taskCode,
          href: taskHref(task),
        });
      }
    }
  }

  const earned: CreditRuleId[] = [];
  if (!sprint.endDate || dayOf(at) <= sprint.endDate.getTime()) {
    earned.push('sprint_on_time');
  }
  if (input.unfinishedCount === 0 && input.doneItems.length > 0) {
    earned.push('zero_spillover');
  }
  if (input.goalAchieved && sprint.goal.trim()) {
    earned.push('sprint_goal');
  }
  if (input.retroDone) {
    earned.push('retro_done');
  }
  for (const personId of teamRecipients(project, input.actorId)) {
    for (const ruleId of earned) {
      awards.push({
        personId,
        ruleId,
        projectId: project._id,
        sprintId: sprint._id,
        sourceKey: `sprint:${sprintKey}:${ruleId}:${personId}`,
        subject: sprint.name,
        href,
      });
    }
  }
  await award(awards, at);
}

/** A blocker resolved within the SLA, by someone other than the person who raised it. */
export async function awardBlockerResolved(input: {
  task: Pick<TaskDoc, '_id' | 'taskCode' | 'projectId'>;
  blocker: TaskBlocker;
  resolverId: string;
  at: Date;
}): Promise<boolean> {
  const { blockerSlaHours } = await getCreditSettings();
  const withinSla = input.at.getTime() - input.blocker.since.getTime() <= blockerSlaHours * HOUR_MS;
  if (!withinSla || input.resolverId === input.blocker.by) {
    return false;
  }
  await award(
    [
      {
        personId: input.resolverId,
        ruleId: 'blocker_sla',
        projectId: input.task.projectId,
        taskId: input.task._id,
        sourceKey: `blocker:${input.task._id.toHexString()}:${input.blocker.since.getTime()}`,
        subject: input.task.taskCode,
        href: taskHref(input.task),
      },
    ],
    input.at,
  );
  return true;
}

/**
 * "Complete project": within and before the deadline, and all milestones (every release released by its
 * target date). Paid to the project's Scrum Masters and the Manager completing it.
 */
export async function awardProjectCompleted(input: {
  project: Pick<ProjectDoc, '_id' | 'projectCode' | 'name' | 'scrumMasterIds' | 'deadline'>;
  releases: Pick<ReleaseDoc, 'state' | 'releasedAt' | 'targetDate'>[];
  actorId: string;
  at: Date;
}): Promise<CreditRuleId[]> {
  const { project, at } = input;
  const earned: CreditRuleId[] = [];
  const today = dayOf(at);
  if (project.deadline && today <= project.deadline.getTime()) {
    earned.push('project_within_deadline');
    if (today < project.deadline.getTime()) {
      earned.push('project_before_deadline');
    }
  }
  const onTime = (release: (typeof input.releases)[number]) =>
    release.state === 'released' &&
    (!release.targetDate || (release.releasedAt ? dayOf(release.releasedAt) : today) <= release.targetDate.getTime());
  if (input.releases.length > 0 && input.releases.every(onTime)) {
    earned.push('milestones_achieved');
  }
  const projectKey = project._id.toHexString();
  await award(
    teamRecipients(project, input.actorId, true).flatMap((personId) =>
      earned.map((ruleId) => ({
        personId,
        ruleId,
        projectId: project._id,
        sourceKey: `project:${projectKey}:${ruleId}:${personId}`,
        subject: project.name,
        href: `/projects/${project.projectCode}`,
      })),
    ),
    at,
  );
  return earned;
}

// ---------- Reading ----------

export const LEADERBOARD_PERIODS = ['month', 'last_month', 'all'] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

/** Start (inclusive) and end (exclusive) of a period, in the company's calendar months. */
function periodRange(period: LeaderboardPeriod, now: Date): { from?: Date; to?: Date } {
  if (period === 'all') {
    return {};
  }
  const today = companyToday(now, APP_TIME_ZONE);
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  // Company midnight is earlier than UTC midnight east of UTC; the offset keeps the boundary on the local day.
  const offset = today.getTime() - dayStartUtc(now);
  if (period === 'month') {
    return { from: new Date(monthStart.getTime() - offset) };
  }
  const lastMonthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
  return { from: new Date(lastMonthStart.getTime() - offset), to: new Date(monthStart.getTime() - offset) };
}

/** The UTC instant at which the company's current day began. */
function dayStartUtc(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const sinceMidnight = ((get('hour') * 60 + get('minute')) * 60 + get('second')) * 1000 + now.getUTCMilliseconds();
  return now.getTime() - sinceMidnight;
}

export interface LeaderboardRow {
  rank: number;
  person: Pick<Person, 'id' | 'name' | 'avatar' | 'jobTitle'> | null;
  personId: string;
  points: number;
  awards: number;
}

export async function getLeaderboard(input: {
  period: LeaderboardPeriod;
  projectId: ObjectId | null;
  limit: number;
}): Promise<LeaderboardRow[]> {
  const { from, to } = periodRange(input.period, new Date());
  const match: Record<string, unknown> = {};
  if (from || to) {
    match.at = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  }
  if (input.projectId) {
    match.projectId = input.projectId;
  }
  const rows = await (
    await getDb()
  )
    .collection<CreditDoc>(COLLECTIONS.credits)
    .aggregate<{ _id: string; points: number; awards: number }>([
      { $match: match },
      { $group: { _id: '$personId', points: { $sum: '$points' }, awards: { $sum: 1 } } },
      { $sort: { points: -1, _id: 1 } },
      { $limit: input.limit },
    ])
    .toArray();
  const people = await findPeople(rows.map((row) => row._id));
  // Equal points share a rank (1, 2, 2, 4).
  let previous: number | null = null;
  let rank = 0;
  return rows.map((row, index) => {
    if (row.points !== previous) {
      rank = index + 1;
      previous = row.points;
    }
    const person = people.get(row._id);
    return {
      rank,
      personId: row._id,
      person: person ? { id: person.id, name: person.name, avatar: person.avatar, jobTitle: person.jobTitle } : null,
      points: row.points,
      awards: row.awards,
    };
  });
}

export interface PersonCredits {
  total: number;
  thisMonth: number;
  recent: Pick<CreditDoc, 'ruleId' | 'points' | 'subject' | 'href' | 'at'>[];
}

export async function getPersonCredits(personId: string, recentLimit: number): Promise<PersonCredits> {
  const credits = (await getDb()).collection<CreditDoc>(COLLECTIONS.credits);
  const { from } = periodRange('month', new Date());
  const [totals, recent] = await Promise.all([
    credits
      .aggregate<{ total: number; thisMonth: number }>([
        { $match: { personId } },
        {
          $group: {
            _id: null,
            total: { $sum: '$points' },
            thisMonth: { $sum: { $cond: [{ $gte: ['$at', from] }, '$points', 0] } },
          },
        },
      ])
      .next(),
    // limit(0) would mean "no limit" in MongoDB, so skip the query when no history is wanted.
    recentLimit > 0
      ? credits
          .find({ personId }, { projection: { ruleId: 1, points: 1, subject: 1, href: 1, at: 1 } })
          .sort({ at: -1 })
          .limit(recentLimit)
          .toArray()
      : Promise.resolve([]),
  ]);
  return { total: totals?.total ?? 0, thisMonth: totals?.thisMonth ?? 0, recent };
}

/** Projects for the leaderboard filter (new-format, not archived), by name. */
export async function listCreditProjects(): Promise<{ id: ObjectId; code: string; name: string }[]> {
  const projects = await (
    await getDb()
  )
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ template: { $exists: true }, status: { $ne: 'archived' } }, { projection: { projectCode: 1, name: 1 } })
    .sort({ name: 1 })
    .toArray();
  return projects.map((project) => ({ id: project._id, code: project.projectCode, name: project.name }));
}
