'use server';

import { refresh } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canMoveTaskBetweenBacklogAndSprint } from '@/lib/auth/permissions';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, SprintDoc, TaskDoc } from '@/lib/db/types';

export interface MoveResult {
  error?: string;
}

const BACKLOG = 'backlog';
const input = z.object({
  taskCode: z.string().regex(/^P\d+-\d{4,}$/),
  target: z.union([z.literal(BACKLOG), z.string().refine((value) => ObjectId.isValid(value))]),
});

/**
 * Moves a work item into an open sprint, or back to the backlog. Its sub-tasks move with it.
 * Moving into a sprint also puts the item in that sprint's release; moving back to the
 * backlog takes it out of its release (unplanned work belongs to no release).
 */
export async function moveTaskToSprint(taskCode: string, target: string): Promise<MoveResult> {
  const user = await requireUser();
  const parsed = input.safeParse({ taskCode, target });
  if (!parsed.success) {
    return { error: 'That move is not valid.' };
  }
  if (!canMoveTaskBetweenBacklogAndSprint()) {
    return { error: 'You cannot move tasks between the backlog and a sprint.' };
  }

  try {
    const db = await getDb();
    const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
    const task = await tasks.findOne({ taskCode: parsed.data.taskCode, type: { $exists: true } });
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    if (task.type === 'epic' || task.type === 'subtask') {
      return { error: 'Epics and sub-tasks are not moved on their own.' };
    }

    let sprint: SprintDoc | null = null;
    if (parsed.data.target !== BACKLOG) {
      sprint = await db.collection<SprintDoc>(COLLECTIONS.sprints).findOne({
        _id: new ObjectId(parsed.data.target),
        projectId: task.projectId,
        state: { $in: ['active', 'planned'] },
      });
      if (!sprint) {
        return { error: 'That sprint is closed or does not belong to this project.' };
      }
    }
    const nextSprintId = sprint?._id ?? null;
    if ((task.sprintId === null && nextSprintId === null) || (nextSprintId && task.sprintId?.equals(nextSprintId))) {
      return {};
    }

    const now = new Date();
    const update = sprint
      ? { sprintId: sprint._id, releaseId: sprint.releaseId, updatedAt: now }
      : { sprintId: null, releaseId: null, updatedAt: now };
    // The move (with its sub-tasks) and its audit row are saved together.
    await inTransaction(async (session, tx) => {
      await tx
        .collection<TaskDoc>(COLLECTIONS.tasks)
        .updateMany({ $or: [{ _id: task._id }, { parentId: task._id }] }, { $set: update }, { session });
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: user.id,
          action: 'task.sprint_changed',
          entityType: 'task',
          entityId: task._id,
          projectId: task.projectId,
          before: { sprintId: task.sprintId, releaseId: task.releaseId ?? null },
          after: { sprintId: nextSprintId, releaseId: sprint?.releaseId ?? null },
          at: now,
        },
        { session },
      );
    });
  } catch (cause) {
    console.error('moveTaskToSprint failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }

  refresh();
  return {};
}

/**
 * Form version of moveTaskToSprint, for the Sprint field on the ticket page (a dropdown, so moving works from the
 * keyboard and on touch screens). Bound in the page: changeTaskSprint.bind(null, taskCode). The form sends `value`:
 * a sprint id or "backlog".
 */
export async function changeTaskSprint(
  taskCode: string,
  _prev: MoveResult | undefined,
  formData: FormData,
): Promise<MoveResult> {
  return moveTaskToSprint(taskCode, String(formData.get('value') ?? ''));
}
