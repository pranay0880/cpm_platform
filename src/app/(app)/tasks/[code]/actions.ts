'use server';

import { refresh } from 'next/cache';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import {
  canAssignTask,
  canCommentOnTask,
  canEditTask,
  canMoveToDone,
  canReopen,
  DONE_LOCKED_MESSAGE,
  REOPEN_LOCKED_MESSAGE,
} from '@/lib/auth/permissions';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, CommentDoc, ProjectDoc, TaskDoc } from '@/lib/db/types';
import { isActiveAppUser } from '@/lib/authx/directory';
import { buildTaskKey } from '@/lib/tasks/task-key';
import { EDIT_VALUE, EDITABLE_FIELDS, type EditableField } from '@/lib/tasks/editable';
import { commentExcerpt, mentionedIds } from '@/lib/mentions';
import { audienceOf, notify, notifyAssignment, notifyStatusChange, watchTask } from '@/lib/services/notifications';
import { announce } from '@/lib/services/teams';
import { awardBlockerResolved, creditStatusChange, safelyAward } from '@/lib/services/credits';
import { approvalOnMove, decideApproval, type ApprovalDecision } from '@/lib/services/approvals';
import { AWAITING_APPROVAL_MESSAGE, isAwaitingApproval } from '@/lib/tasks/approval';

export interface ActionState {
  error?: string;
}

const MAX_COMMENT_LENGTH = 5000;
/** Characters of a comment stored in its notification; the display clamps it to 3 lines. */
const EXCERPT_LENGTH = 300;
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
    const target = project?.statuses.find((status) => status.id === statusId.data);
    if (!project || !target) {
      return { error: 'That status is not part of this project’s workflow.' };
    }
    const current = project.statuses.find((status) => status.id === task.statusId);
    if (current?.category === 'done' && target.category !== 'done' && !canReopen(user, task, project)) {
      return { error: REOPEN_LOCKED_MESSAGE };
    }
    if (target.category === 'done' && !canMoveToDone(user, task, project)) {
      return { error: DONE_LOCKED_MESSAGE };
    }
    if (task.statusId === statusId.data) {
      return {};
    }
    // Waiting for approval: only Approve or Reject moves it on (§4.2).
    if (isAwaitingApproval(task, project.statuses)) {
      return { error: AWAITING_APPROVAL_MESSAGE };
    }

    const now = new Date();
    const approval = approvalOnMove(task, project, task.statusId, statusId.data, user.id, now);
    // The move and its audit row are saved together, or not at all.
    const moved = await inTransaction(async (session, tx) => {
      const result = await tx
        .collection<TaskDoc>(COLLECTIONS.tasks)
        .updateOne(
          { _id: task._id, statusId: task.statusId },
          { $set: { statusId: statusId.data, updatedAt: now, ...(approval ? { approval } : {}) } },
          { session },
        );
      if (result.matchedCount === 0) {
        return false;
      }
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: user.id,
          action: 'task.status_changed',
          entityType: 'task',
          entityId: task._id,
          projectId: task.projectId,
          before: { statusId: task.statusId },
          after: { statusId: statusId.data },
          at: now,
        },
        { session },
      );
      return true;
    });
    if (!moved) {
      return { error: 'Someone else changed this ticket. Reload and try again.' };
    }
    // Closing pays credits to the assignee; reopening takes them back.
    await safelyAward('status change', () =>
      creditStatusChange({
        task,
        fromStatusId: task.statusId,
        toStatusId: statusId.data,
        doneIds: new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id)),
        at: now,
      }),
    );
    await notifyStatusChange({ actorId: user.id, task, project, statusId: statusId.data });
    announce({
      kind: 'status',
      actorId: user.id,
      projectId: task.projectId,
      task,
      from: project.statuses.find((status) => status.id === task.statusId)?.name ?? 'No status',
      to: target.name,
      done: target.category === 'done',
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
    const { task } = await loadTask(taskCode);
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    const authorId = user.id;
    const now = new Date();
    await inTransaction(async (session, tx) => {
      const inserted = await tx
        .collection<Omit<CommentDoc, '_id'>>(COLLECTIONS.comments)
        .insertOne({ taskId: task._id, authorId, body: body.data, createdAt: now }, { session });
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: authorId,
          action: 'task.commented',
          entityType: 'task',
          entityId: task._id,
          projectId: task.projectId,
          before: null,
          after: { commentId: inserted.insertedId },
          at: now,
        },
        { session },
      );
    });

    // People @mentioned get "mentioned you"; everyone else following the ticket gets "commented on".
    const mentioned = mentionedIds(body.data);
    const excerpt = commentExcerpt(body.data, EXCERPT_LENGTH);
    await notify({
      type: 'mention',
      actorId: authorId,
      recipients: mentioned,
      projectId: task.projectId,
      task,
      excerpt,
    });
    await notify({
      type: 'commented',
      actorId: authorId,
      recipients: [...audienceOf(task)].filter((id) => !mentioned.includes(id)),
      projectId: task.projectId,
      task,
      excerpt,
    });
    announce({ kind: 'comment', actorId: authorId, projectId: task.projectId, task, excerpt });
    // Commenting on a ticket means you follow it from now on.
    await watchTask(task._id, [authorId]);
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
    // Anyone may set the assignee (to themselves or others); every other field needs edit rights.
    const allowed =
      field === 'assigneeId' ? canAssignTask() : canEditTask(user, { assigneeId: task.assigneeId ?? null });
    if (!allowed) {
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
    await inTransaction(async (session, tx) => {
      await tx
        .collection<TaskDoc>(COLLECTIONS.tasks)
        .updateOne({ _id: task._id }, { $set: { [field]: parsed.data, updatedAt: now } }, { session });
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: user.id,
          action: 'task.updated',
          entityType: 'task',
          entityId: task._id,
          projectId: task.projectId,
          before: { [field]: before },
          after: { [field]: parsed.data },
          at: now,
        },
        { session },
      );
    });
    if (field === 'assigneeId') {
      await notifyAssignment({
        actorId: user.id,
        task,
        from: task.assigneeId ?? null,
        to: (parsed.data as string | null) ?? null,
      });
      if ((task.assigneeId ?? null) !== ((parsed.data as string | null) ?? null)) {
        announce({
          kind: 'assigned',
          actorId: user.id,
          projectId: task.projectId,
          task,
          to: (parsed.data as string | null) ?? null,
        });
      }
    }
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

    const firstStatus = [...project.statuses].sort((a, b) => a.order - b.order)[0];
    const creatorId = user.id;
    const now = new Date();
    // Counter, sub-task and audit row in one transaction. The counter is still atomic: two people adding at
    // once never get the same key.
    const { taskCode, insertedId } = await inTransaction(async (session, tx) => {
      const counted = await tx
        .collection<ProjectDoc>(COLLECTIONS.projects)
        .findOneAndUpdate({ _id: project._id }, { $inc: { taskCounter: 1 } }, { returnDocument: 'after', session });
      const seq = Number(counted?.taskCounter);
      const code = buildTaskKey(project.projectNumber, seq);
      const inserted = await tx.collection<Omit<TaskDoc, '_id'>>(COLLECTIONS.tasks).insertOne(
        {
          projectId: project._id,
          taskCode: code,
          seq,
          type: 'subtask',
          parentId: parent._id,
          epicId: null,
          title: title.data,
          description: '',
          statusId: firstStatus?.id ?? 'todo',
          assigneeId: parent.assigneeId,
          reporterId: creatorId,
          watcherIds: [...new Set([creatorId, parent.assigneeId].filter((id): id is string => Boolean(id)))],
          priority: parent.priority,
          dueDate: null,
          releaseId: parent.releaseId ?? null,
          sprintId: parent.sprintId,
          storyPoints: null,
          labels: [],
          order: seq,
          createdAt: now,
          updatedAt: now,
        },
        { session },
      );
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: creatorId,
          action: 'task.subtask_added',
          entityType: 'task',
          entityId: inserted.insertedId,
          projectId: project._id,
          before: null,
          after: { taskCode: code, parent: parent.taskCode },
          at: now,
        },
        { session },
      );
      return { taskCode: code, insertedId: inserted.insertedId };
    });
    // The sub-task takes the parent's assignee: tell them, unless they added it themselves.
    await notifyAssignment({
      actorId: creatorId,
      task: { _id: insertedId, taskCode, title: title.data, projectId: project._id },
      from: null,
      to: parent.assigneeId ?? null,
    });
    announce({
      kind: 'created',
      actorId: creatorId,
      projectId: project._id,
      task: { taskCode, title: title.data, type: 'subtask' },
      assigneeId: parent.assigneeId ?? null,
    });
  } catch (cause) {
    console.error('addSubtask failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}

const decisionComment = z.string().trim().max(MAX_COMMENT_LENGTH, `Use at most ${MAX_COMMENT_LENGTH} characters.`);

/**
 * Approve or reject a ticket waiting for approval (§4.2). Bound in the page: decideTaskApproval.bind(null, taskCode,
 * 'approve' | 'reject'). The form sends `comment`, required to reject.
 */
export async function decideTaskApproval(
  taskCode: string,
  decision: ApprovalDecision,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (decision !== 'approve' && decision !== 'reject') {
    return { error: GENERIC_ERROR };
  }
  const comment = decisionComment.safeParse(formData.get('comment') ?? '');
  if (!comment.success) {
    return { error: comment.error.issues[0]?.message ?? 'Check the comment.' };
  }
  try {
    const error = await decideApproval({ user, taskCode, decision, comment: comment.data || null });
    if (error) {
      return { error };
    }
  } catch (cause) {
    console.error('decideTaskApproval failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return {};
}

const blockerReason = z
  .string()
  .trim()
  .min(3, 'Say what is blocking it (at least 3 characters).')
  .max(500, 'Use at most 500 characters.');

/**
 * Marks a ticket as blocked, with the reason. Anyone can raise a blocker, like a comment. Bound in the page:
 * markBlocked.bind(null, taskCode). The form sends `reason`.
 */
export async function markBlocked(
  taskCode: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const reason = blockerReason.safeParse(formData.get('reason') ?? '');
  if (!reason.success) {
    return { error: reason.error.issues[0]?.message };
  }
  try {
    const { task } = await loadTask(taskCode);
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    if (task.blocked) {
      return { error: 'This ticket is already blocked.' };
    }
    const project = await (
      await getDb()
    )
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .findOne({ _id: task.projectId }, { projection: { statuses: 1 } });
    if (project?.statuses.find((status) => status.id === task.statusId)?.category === 'done') {
      return { error: 'A ticket that’s done can’t be blocked.' };
    }
    const now = new Date();
    const blocked = { reason: reason.data, by: user.id, since: now };
    const saved = await inTransaction(async (session, tx) => {
      const result = await tx
        .collection<TaskDoc>(COLLECTIONS.tasks)
        .updateOne(
          { _id: task._id, $or: [{ blocked: null }, { blocked: { $exists: false } }] },
          { $set: { blocked, updatedAt: now } },
          { session },
        );
      if (result.matchedCount === 0) {
        return false;
      }
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: user.id,
          action: 'task.blocked',
          entityType: 'task',
          entityId: task._id,
          projectId: task.projectId,
          before: null,
          after: { reason: reason.data },
          at: now,
        },
        { session },
      );
      return true;
    });
    if (!saved) {
      return { error: 'Someone else blocked this ticket a moment ago. Reload to see why.' };
    }
    // The assignee and followers hear about it, as with a comment.
    await notify({
      type: 'commented',
      actorId: user.id,
      recipients: [...audienceOf(task)],
      projectId: task.projectId,
      task,
      excerpt: `Blocked: ${commentExcerpt(reason.data, EXCERPT_LENGTH)}`,
    });
  } catch (cause) {
    console.error('markBlocked failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return {};
}

/**
 * Resolves a ticket's blocker. Anyone can, since the person who unblocks work is often not its assignee.
 * Resolving someone else's blocker within the SLA earns credits. Bound: resolveBlocker.bind(null, taskCode).
 */
export async function resolveBlocker(taskCode: string): Promise<ActionState> {
  const user = await requireUser();
  try {
    const { task } = await loadTask(taskCode);
    if (!task) {
      return { error: 'This task no longer exists.' };
    }
    const blocker = task.blocked;
    if (!blocker) {
      return {};
    }
    const now = new Date();
    const saved = await inTransaction(async (session, tx) => {
      const result = await tx
        .collection<TaskDoc>(COLLECTIONS.tasks)
        .updateOne(
          { _id: task._id, 'blocked.since': blocker.since },
          { $set: { blocked: null, updatedAt: now } },
          { session },
        );
      if (result.matchedCount === 0) {
        return false;
      }
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: user.id,
          action: 'task.unblocked',
          entityType: 'task',
          entityId: task._id,
          projectId: task.projectId,
          before: { reason: blocker.reason, since: blocker.since },
          after: null,
          at: now,
        },
        { session },
      );
      return true;
    });
    if (saved) {
      await safelyAward('blocker', () => awardBlockerResolved({ task, blocker, resolverId: user.id, at: now }));
    }
  } catch (cause) {
    console.error('resolveBlocker failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return {};
}
