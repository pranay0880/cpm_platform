'use server';

import { refresh } from 'next/cache';
import { ObjectId, type Db } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectRoles } from '@/lib/services/project-roles';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { isReviewStatus } from '@/lib/sprints/review';
import { notify } from '@/lib/services/notifications';
import { announce } from '@/lib/services/teams';
import { formatDate } from '@/lib/format';
import { createNextSprint, retryOnDuplicateKey } from '@/lib/services/sprint-next';
import { awardSprintCompleted, awardSprintStarted, safelyAward } from '@/lib/services/credits';
import { companyToday } from '@/lib/sprints/next';

export interface SprintActionState {
  error?: string;
  /** True once the change is saved; the dialog closes. */
  ok?: boolean;
}

const BACKLOG = 'backlog';

/** Everyone assigned work (items or sub-tasks) in a sprint. */
async function sprintAssignees(db: Db, sprintId: ObjectId): Promise<string[]> {
  const ids = await db.collection<TaskDoc>(COLLECTIONS.tasks).distinct('assigneeId', { sprintId });
  return ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (value: string) => new Date(`${value}T00:00:00Z`);

const startInput = z
  .object({
    startDate: z.string().regex(DATE, 'Enter a start date.'),
    endDate: z.string().regex(DATE, 'Enter an end date.'),
    goal: z.string().trim().max(1000, 'Use at most 1000 characters.'),
  })
  .refine((input) => input.endDate > input.startDate, {
    message: 'The end date must be after the start date.',
  });

/** The "target" value meaning "the sprint created by Create the next sprint". */
const NEW_SPRINT = 'new';
const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';

const completeInput = z
  .object({
    target: z.union([z.literal(BACKLOG), z.literal(NEW_SPRINT), z.string().refine((value) => ObjectId.isValid(value))]),
    createNext: z.boolean(),
    goalAchieved: z.boolean(),
    retroDone: z.boolean(),
  })
  .refine((input) => input.target !== NEW_SPRINT || input.createNext, {
    message: 'Tick “Create the next sprint” to move work into it.',
  });

/** The project and one of its sprints, or an error message. */
async function loadSprint(projectCode: string, sprintId: string) {
  if (!ObjectId.isValid(sprintId)) {
    return { error: 'This sprint no longer exists.' } as const;
  }
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } });
  const sprint = project
    ? await db
        .collection<SprintDoc>(COLLECTIONS.sprints)
        .findOne({ _id: new ObjectId(sprintId), projectId: project._id })
    : null;
  if (!project || !sprint) {
    return { error: 'This sprint no longer exists.' } as const;
  }
  return { db, project, sprint } as const;
}

/**
 * Starts a planned sprint: sets its dates and goal and records the committed story points.
 * A project has at most one active sprint. Bound in the page: startSprint.bind(null, code, sprintId).
 */
export async function startSprint(
  projectCode: string,
  sprintId: string,
  _prev: SprintActionState | undefined,
  formData: FormData,
): Promise<SprintActionState> {
  const user = await requireUser();
  if (!canManageReleases(user, await getProjectRoles(projectCode))) {
    return { error: 'Only a Manager or this project’s Scrum Master can start a sprint.' };
  }
  const parsed = startInput.safeParse({
    startDate: formData.get('startDate'),
    endDate: formData.get('endDate'),
    goal: formData.get('goal') ?? '',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the dates.' };
  }

  try {
    const loaded = await loadSprint(projectCode, sprintId);
    if ('error' in loaded) {
      return { error: loaded.error };
    }
    const { db, project, sprint } = loaded;
    if (sprint.state !== 'planned') {
      return { error: 'Only a planned sprint can be started.' };
    }
    const sprints = db.collection<SprintDoc>(COLLECTIONS.sprints);
    const active = await sprints.findOne({ projectId: project._id, state: 'active' }, { projection: { name: 1 } });
    if (active) {
      return { error: `${active.name} is still active. Complete it before starting another sprint.` };
    }

    const tasks = await db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ sprintId: sprint._id, type: { $nin: ['epic', 'subtask'] } }, { projection: { storyPoints: 1 } })
      .toArray();
    const committedPoints = tasks.reduce((total, task) => total + (task.storyPoints ?? 0), 0);

    const now = new Date();
    const input = parsed.data;
    // The state guard makes a double submit harmless: only one update matches. The start and its audit row
    // are saved together.
    const started = await inTransaction(async (session, tx) => {
      const result = await tx.collection<SprintDoc>(COLLECTIONS.sprints).updateOne(
        { _id: sprint._id, state: 'planned' },
        {
          $set: {
            state: 'active',
            startDate: toDate(input.startDate),
            endDate: toDate(input.endDate),
            goal: input.goal,
            startedAt: now,
            committedPoints,
            updatedAt: now,
          },
        },
        { session },
      );
      if (result.modifiedCount === 0) {
        return false;
      }
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: user.id,
          action: 'sprint.started',
          entityType: 'sprint',
          entityId: sprint._id,
          projectId: project._id,
          before: { state: 'planned' },
          after: { state: 'active', startDate: input.startDate, endDate: input.endDate, committedPoints },
          at: now,
        },
        { session },
      );
      return true;
    });
    if (!started) {
      return { error: 'Someone else changed this sprint. Reload and try again.' };
    }
    // Planning on time: started on or before its planned start date (the date before this start).
    await safelyAward('sprint started', () => awardSprintStarted({ project, sprint, actorId: user.id, at: now }));
    // Everyone with work in the sprint hears that it started, and when it ends.
    const endDate = toDate(input.endDate);
    await notify({
      type: 'sprint_started',
      actorId: user.id,
      recipients: await sprintAssignees(db, sprint._id),
      projectId: project._id,
      subject: sprint.name,
      detail: endDate ? `ends ${formatDate(endDate)}` : null,
      href: `/projects/${project.projectCode}/board?sprint=${sprint._id.toHexString()}`,
    });
    announce({
      kind: 'sprint_started',
      actorId: user.id,
      projectId: project._id,
      sprintName: sprint.name,
      detail: endDate
        ? `Ends ${formatDate(endDate)} · ${committedPoints} points committed`
        : `${committedPoints} points committed`,
      href: `/projects/${project.projectCode}/board?sprint=${sprint._id.toHexString()}`,
    });
  } catch (cause) {
    console.error('startSprint failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }

  refresh();
  return { ok: true };
}

/**
 * Completes the active sprint. Done work stays in it; unfinished work (and its sub-tasks) moves
 * to the backlog or a planned sprint. Refused while any item is in review: review work is not
 * carried over, so the team finishes or reopens it first.
 */
export async function completeSprint(
  projectCode: string,
  sprintId: string,
  _prev: SprintActionState | undefined,
  formData: FormData,
): Promise<SprintActionState> {
  const user = await requireUser();
  if (!canManageReleases(user, await getProjectRoles(projectCode))) {
    return { error: 'Only a Manager or this project’s Scrum Master can complete a sprint.' };
  }
  const parsed = completeInput.safeParse({
    target: formData.get('target') ?? BACKLOG,
    createNext: formData.get('createNext') === 'on',
    goalAchieved: formData.get('goalAchieved') === 'on',
    retroDone: formData.get('retroDone') === 'on',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Choose where unfinished work goes.' };
  }

  try {
    const loaded = await loadSprint(projectCode, sprintId);
    if ('error' in loaded) {
      return { error: loaded.error };
    }
    const { db, project, sprint } = loaded;
    if (sprint.state !== 'active') {
      return { error: 'Only the active sprint can be completed.' };
    }

    let next: SprintDoc | null = null;
    if (parsed.data.target !== BACKLOG && parsed.data.target !== NEW_SPRINT) {
      next = await db.collection<SprintDoc>(COLLECTIONS.sprints).findOne({
        _id: new ObjectId(parsed.data.target),
        projectId: project._id,
        state: 'planned',
      });
      if (!next) {
        return { error: 'That sprint is no longer planned. Choose another.' };
      }
    }

    const tasksCollection = db.collection<TaskDoc>(COLLECTIONS.tasks);
    // Read before unfinished work moves out, so everyone who had work in the sprint is told.
    const assignees = await sprintAssignees(db, sprint._id);
    const items = await tasksCollection
      .find(
        { sprintId: sprint._id, type: { $nin: ['epic', 'subtask'] } },
        { projection: { taskCode: 1, statusId: 1, storyPoints: 1, releaseId: 1, assigneeId: 1, type: 1 } },
      )
      .toArray();
    const statusById = new Map(project.statuses.map((status) => [status.id, status]));
    const inReview = items.filter((task) => {
      const status = statusById.get(task.statusId);
      return status ? isReviewStatus(status) : false;
    });
    if (inReview.length > 0) {
      return {
        error: `Can’t complete the sprint: ${inReview.map((task) => task.taskCode).join(', ')} ${
          inReview.length === 1 ? 'is' : 'are'
        } in review. Move ${inReview.length === 1 ? 'it' : 'them'} to Done, or back to In Progress, first.`,
      };
    }

    const isDone = (task: TaskDoc) => statusById.get(task.statusId)?.category === 'done';
    const unfinished = items.filter((task) => !isDone(task));
    const completedPoints = items.filter(isDone).reduce((total, task) => total + (task.storyPoints ?? 0), 0);

    const now = new Date();
    // Closing the sprint, creating the next one, moving unfinished work and the audit rows are one transaction:
    // all saved, or none. A clash numbering the next sprint retries the whole transaction.
    const outcome = await retryOnDuplicateKey(() =>
      inTransaction(async (session, tx) => {
        const result = await tx
          .collection<SprintDoc>(COLLECTIONS.sprints)
          .updateOne(
            { _id: sprint._id, state: 'active' },
            {
              $set: {
                state: 'closed',
                completedAt: now,
                completedPoints,
                goalAchieved: parsed.data.goalAchieved,
                retroDone: parsed.data.retroDone,
                updatedAt: now,
              },
            },
            { session },
          );
        if (result.modifiedCount === 0) {
          return null;
        }
        // "Create the next sprint": a planned sprint in the same release, ready to receive unfinished work.
        const createdSprint = parsed.data.createNext
          ? await createNextSprint(tx, sprint, user.id, companyToday(now, APP_TIME_ZONE), session)
          : null;
        const target = parsed.data.target === NEW_SPRINT ? createdSprint : next;
        const targetId = target?._id ?? null;
        const targetReleaseId = target?.releaseId ?? null;
        if (unfinished.length > 0) {
          const ids = unfinished.map((task) => task._id);
          await tx
            .collection<TaskDoc>(COLLECTIONS.tasks)
            .updateMany(
              { $or: [{ _id: { $in: ids } }, { parentId: { $in: ids } }] },
              { $set: { sprintId: targetId, releaseId: targetReleaseId, updatedAt: now } },
              { session },
            );
        }
        await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertMany(
          [
            {
              actorId: user.id,
              action: 'sprint.completed',
              entityType: 'sprint',
              entityId: sprint._id,
              projectId: project._id,
              before: { state: 'active' },
              after: {
                state: 'closed',
                completedPoints,
                doneCount: items.length - unfinished.length,
                carriedOver: unfinished.length,
                carriedTo: targetId,
              },
              at: now,
            },
            ...unfinished.map((task) => ({
              actorId: user.id,
              action: 'task.sprint_changed' as const,
              entityType: 'task' as const,
              entityId: task._id,
              projectId: project._id,
              before: { sprintId: sprint._id, releaseId: task.releaseId ?? null },
              after: { sprintId: targetId, releaseId: targetReleaseId },
              at: now,
            })),
          ],
          { session },
        );
        return { created: createdSprint, target };
      }),
    );
    if (!outcome) {
      return { error: 'Someone else changed this sprint. Reload and try again.' };
    }
    const created = outcome.created;
    next = outcome.target;
    // Credit points: QA pass per closed ticket, and the team credits to whoever runs the project.
    await safelyAward('sprint completed', () =>
      awardSprintCompleted({
        project,
        sprint,
        actorId: user.id,
        at: now,
        doneItems: items.filter(isDone),
        unfinishedCount: unfinished.length,
        doneIds: new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id)),
        goalAchieved: parsed.data.goalAchieved,
        retroDone: parsed.data.retroDone,
      }),
    );
    const doneCount = items.length - unfinished.length;
    const completedDetail =
      unfinished.length > 0
        ? `${doneCount} done · ${unfinished.length} moved to ${next ? next.name : 'the backlog'}`
        : `${doneCount} done${created ? ` · ${created.name} created` : ''}`;
    const completedHref = `/projects/${project.projectCode}/board?sprint=${(next?._id ?? created?._id ?? sprint._id).toHexString()}`;
    announce({
      kind: 'sprint_completed',
      actorId: user.id,
      projectId: project._id,
      sprintName: sprint.name,
      detail: completedDetail,
      href: completedHref,
    });
    await notify({
      type: 'sprint_completed',
      actorId: user.id,
      recipients: assignees,
      projectId: project._id,
      subject: sprint.name,
      detail: completedDetail,
      href: completedHref,
    });
  } catch (cause) {
    console.error('completeSprint failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }

  refresh();
  return { ok: true };
}
