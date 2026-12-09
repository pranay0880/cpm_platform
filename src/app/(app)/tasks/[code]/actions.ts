'use server';

import { refresh } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canCommentOnTask, canEditTask } from '@/lib/auth/permissions';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, CommentDoc, ProjectDoc, TaskDoc } from '@/lib/db/types';
import { isActiveAppUser } from '@/lib/authx/directory';
import { buildTaskKey } from '@/lib/tasks/task-key';
import { EDIT_VALUE, EDITABLE_FIELDS, type EditableField } from '@/lib/tasks/editable';

export interface ActionState {
  error?: string;
}

const MAX_COMMENT_LENGTH = 5000;
const GENERIC_ERROR = 'Something went wrong. Please try again.';

async function loadTask(taskCode: string) {
  const db = await getDb();
  const task = await db.collection<TaskDoc>(COLLECTIONS.tasks).findOne({ taskCode, type: { $exists: true } });
  return { db, task };
}

/** Bound to the task code in the page: changeTaskStatus.bind(null, taskCode). */
export async function changeTaskStatus(
  taskCode: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const statusId = z.string().min(1).max(64).safeParse(formData.get('statusId'));
  if (!statusId.success) {
    return { error: 'Choose a status.' };
  }

  try {
    const { db, task } = await loadTask(taskCode);
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    if (!canEditTask(user, { assigneeId: task.assigneeId ?? null })) {
      return { error: 'You can only change the status of tasks assigned to you.' };
    }
    const project = await db.collection<ProjectDoc>(COLLECTIONS.projects).findOne({ _id: task.projectId });
    if (!project?.statuses.some((status) => status.id === statusId.data)) {
      return { error: 'That status is not part of this project’s workflow.' };
    }
    if (task.statusId === statusId.data) {
      return {};
    }

    const now = new Date();
    await db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .updateOne({ _id: task._id }, { $set: { statusId: statusId.data, updatedAt: now } });
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne({
      actorId: user.id,
      action: 'task.status_changed',
      entityType: 'task',
      entityId: task._id,
      projectId: task.projectId,
      before: { statusId: task.statusId },
      after: { statusId: statusId.data },
      at: now,
    });
  } catch (cause) {
    console.error('changeTaskStatus failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}

/** Bound to the task code in the page: addComment.bind(null, taskCode). */
export async function addComment(
  taskCode: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const body = z.string().trim().min(1).max(MAX_COMMENT_LENGTH).safeParse(formData.get('body'));
  if (!body.success) {
    return { error: `Write a comment of up to ${MAX_COMMENT_LENGTH} characters.` };
  }
  if (!canCommentOnTask()) {
    return { error: 'You cannot comment on this task.' };
  }

  try {
    const { db, task } = await loadTask(taskCode);
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    const authorId = user.id;
    const now = new Date();
    const inserted = await db.collection<Omit<CommentDoc, '_id'>>(COLLECTIONS.comments).insertOne({
      taskId: task._id,
      authorId,
      body: body.data,
      createdAt: now,
    });
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne({
      actorId: authorId,
      action: 'task.commented',
      entityType: 'task',
      entityId: task._id,
      projectId: task.projectId,
      before: null,
      after: { commentId: inserted.insertedId },
      at: now,
    });
  } catch (cause) {
    console.error('addComment failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}

/** Bound in the page: updateTaskField.bind(null, taskCode, field). The form sends `value`. */
export async function updateTaskField(
  taskCode: string,
  field: EditableField,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (!EDITABLE_FIELDS.includes(field)) {
    return { error: 'That field can’t be edited.' };
  }
  const parsed = EDIT_VALUE[field].safeParse(formData.get('value') ?? '');
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the value.' };
  }

  try {
    const { db, task } = await loadTask(taskCode);
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    if (!canEditTask(user, { assigneeId: task.assigneeId ?? null })) {
      return { error: 'Only the assignee or a Scrum Master/Manager can edit this task.' };
    }
    const isWorkItem = task.type !== 'epic' && task.type !== 'subtask';
    if (field === 'type' && !isWorkItem) {
      return { error: 'Epics and sub-tasks keep their type.' };
    }
    if (field === 'assigneeId' && parsed.data) {
      if (!(await isActiveAppUser(parsed.data as string))) {
        return { error: 'That person is not an active user.' };
      }
    }
    if (field === 'storyPoints' && task.type === 'epic') {
      return { error: 'Epics are not estimated; estimate their work items instead.' };
    }
    if (field === 'epicId') {
      if (task.type === 'epic' || task.type === 'subtask') {
        return { error: 'Only stories, bugs, spikes and tasks belong to an epic.' };
      }
      const epicId = parsed.data as ObjectId | null;
      if (epicId) {
        const epic = await db
          .collection<TaskDoc>(COLLECTIONS.tasks)
          .findOne({ _id: epicId, projectId: task.projectId, type: 'epic' }, { projection: { _id: 1 } });
        if (!epic) {
          return { error: 'Choose an epic from the same project.' };
        }
      }
    }

    const before = field === 'acceptanceCriteria' ? (task.acceptanceCriteria ?? '') : task[field];
    if (field === 'type' && parsed.data === task.type) {
      return {};
    }
    const now = new Date();
    await db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .updateOne({ _id: task._id }, { $set: { [field]: parsed.data, updatedAt: now } });
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne({
      actorId: user.id,
      action: 'task.updated',
      entityType: 'task',
      entityId: task._id,
      projectId: task.projectId,
      before: { [field]: before },
      after: { [field]: parsed.data },
      at: now,
    });
  } catch (cause) {
    console.error('updateTaskField failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}

const subtaskTitle = z
  .string()
  .trim()
  .min(3, 'Enter a summary of at least 3 characters.')
  .max(200, 'Use at most 200 characters.');

/**
 * Bound in the page: addSubtask.bind(null, parentTaskCode). The sub-task takes the parent's
 * sprint, release and assignee, so it moves and shows up with its parent.
 */
export async function addSubtask(
  parentTaskCode: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const title = subtaskTitle.safeParse(formData.get('title') ?? '');
  if (!title.success) {
    return { error: title.error.issues[0]?.message };
  }

  try {
    const { db, task: parent } = await loadTask(parentTaskCode);
    if (!parent) {
      return { error: 'This task no longer exists.' };
    }
    if (parent.type === 'epic' || parent.type === 'subtask') {
      return { error: 'Sub-tasks are added to stories, bugs, spikes and tasks.' };
    }
    if (!canEditTask(user, { assigneeId: parent.assigneeId ?? null })) {
      return { error: 'Only the assignee or a Scrum Master/Manager can add sub-tasks here.' };
    }
    const projects = db.collection<ProjectDoc>(COLLECTIONS.projects);
    const project = await projects.findOne({ _id: parent.projectId });
    if (!project) {
      return { error: 'This task’s project no longer exists.' };
    }

    // Atomic counter: two people adding at once never get the same key.
    const counted = await projects.findOneAndUpdate(
      { _id: project._id },
      { $inc: { taskCounter: 1 } },
      { returnDocument: 'after' },
    );
    const seq = Number(counted?.taskCounter);
    const taskCode = buildTaskKey(project.projectNumber, seq);
    const firstStatus = [...project.statuses].sort((a, b) => a.order - b.order)[0];
    const creatorId = user.id;
    const now = new Date();
    const inserted = await db.collection<Omit<TaskDoc, '_id'>>(COLLECTIONS.tasks).insertOne({
      projectId: project._id,
      taskCode,
      seq,
      type: 'subtask',
      parentId: parent._id,
      epicId: null,
      title: title.data,
      description: '',
      statusId: firstStatus?.id ?? 'todo',
      assigneeId: parent.assigneeId,
      reporterId: creatorId,
      priority: parent.priority,
      dueDate: null,
      releaseId: parent.releaseId ?? null,
      sprintId: parent.sprintId,
      storyPoints: null,
      labels: [],
      order: seq,
      createdAt: now,
      updatedAt: now,
    });
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne({
      actorId: creatorId,
      action: 'task.subtask_added',
      entityType: 'task',
      entityId: inserted.insertedId,
      projectId: project._id,
      before: null,
      after: { taskCode, parent: parent.taskCode },
      at: now,
    });
  } catch (cause) {
    console.error('addSubtask failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}
