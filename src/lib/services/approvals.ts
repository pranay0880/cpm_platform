import 'server-only';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { creditStatusChange, safelyAward } from '@/lib/services/credits';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, CommentDoc, ProjectDoc, TaskApproval, TaskDoc } from '@/lib/db/types';
import type { SessionUser } from '@/lib/auth/session';
import { canApprove, OWN_APPROVAL_MESSAGE, runsProject } from '@/lib/auth/permissions';
import { isAwaitingApproval, statusAfterApproval, statusAfterRejection } from '@/lib/tasks/approval';
import type { TaskType } from '@/lib/tasks/constants';
import { peopleById, type PersonRef } from '@/lib/services/tasks';
import {
  audienceOf,
  notify,
  notifyApprovalNeeded,
  notifyIfReadyToClose,
  watchTask,
} from '@/lib/services/notifications';
import { announce } from '@/lib/services/teams';

export type ApprovalDecision = 'approve' | 'reject';

/** The pending approval record for the ticket's current status, if there is one. */
export function pendingApproval(task: Pick<TaskDoc, 'statusId' | 'approval'>): TaskApproval | null {
  const approval = task.approval;
  return approval && approval.state === 'pending' && approval.statusId === task.statusId ? approval : null;
}

/**
 * The approval record to store when a ticket moves from `fromStatusId` into `statusId` by `actorId`: a new pending
 * approval if the new status requires one, otherwise the previous record unchanged.
 */
export function approvalOnMove(
  task: Pick<TaskDoc, 'approval'>,
  project: Pick<ProjectDoc, 'statuses'>,
  fromStatusId: string,
  statusId: string,
  actorId: string,
  now: Date,
): TaskApproval | undefined {
  const status = project.statuses.find((item) => item.id === statusId);
  if (!status?.requiresApproval) {
    return task.approval;
  }
  return {
    state: 'pending',
    statusId,
    requestedBy: actorId,
    requestedAt: now,
    returnStatusId: fromStatusId,
    decidedBy: null,
    decidedAt: null,
    comment: null,
  };
}

/**
 * Approves or rejects a ticket that is waiting for approval. Approve moves it to the next status (a new approval
 * step if that one requires approval too); Reject sends it back where it came from. The decision, the move and the
 * comment are recorded, and the ticket's people are notified. Returns an error message, or null on success.
 */
export async function decideApproval(input: {
  user: SessionUser;
  taskCode: string;
  decision: ApprovalDecision;
  comment: string | null;
}): Promise<string | null> {
  const { user, decision } = input;
  const comment = input.comment?.trim() || null;
  if (decision === 'reject' && !comment) {
    return 'Write why you are rejecting it, so the assignee knows what to change.';
  }

  const db = await getDb();
  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  const task = await tasks.findOne({ taskCode: input.taskCode, type: { $exists: true } });
  if (!task) {
    return 'This ticket no longer exists.';
  }
  const project = await db.collection<ProjectDoc>(COLLECTIONS.projects).findOne({ _id: task.projectId });
  if (!project) {
    return 'This ticket’s project no longer exists.';
  }
  if (!isAwaitingApproval(task, project.statuses)) {
    return 'This is no longer waiting for approval.';
  }
  if (!canApprove(user, project)) {
    return 'Only a Manager or this project’s Scrum Master can approve or reject it.';
  }
  const pending = pendingApproval(task);
  if (pending?.requestedBy === user.id) {
    return OWN_APPROVAL_MESSAGE;
  }

  const current = project.statuses.find((status) => status.id === task.statusId);
  if (!current) {
    return 'This ticket’s status is not part of the project’s workflow.';
  }
  const target =
    decision === 'approve'
      ? (statusAfterApproval(project.statuses, current.id) ?? current)
      : statusAfterRejection(project.statuses, task);

  const now = new Date();
  const decided: TaskApproval = {
    state: decision === 'approve' ? 'approved' : 'rejected',
    statusId: current.id,
    requestedBy: pending?.requestedBy ?? user.id,
    requestedAt: pending?.requestedAt ?? task.updatedAt,
    returnStatusId: pending?.returnStatusId ?? null,
    decidedBy: user.id,
    decidedAt: now,
    comment,
  };
  // Approving into another approval step starts that step, requested by this approver.
  const nextStep = decision === 'approve' && target.id !== current.id && target.requiresApproval;
  const approval = nextStep ? (approvalOnMove(task, project, current.id, target.id, user.id, now) ?? decided) : decided;

  // Guarded by the current status, so two approvers deciding at once can't both win. The move, its audit rows
  // and the decision comment are saved together.
  const saved = await inTransaction(async (session, tx) => {
    const result = await tx
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .updateOne(
        { _id: task._id, statusId: current.id },
        { $set: { statusId: target.id, approval, updatedAt: now } },
        { session },
      );
    if (result.matchedCount === 0) {
      return false;
    }
    const rows: Omit<ActivityDoc, '_id'>[] = [
      {
        actorId: user.id,
        action: decision === 'approve' ? 'task.approved' : 'task.rejected',
        entityType: 'task',
        entityId: task._id,
        projectId: task.projectId,
        before: { statusId: current.id },
        after: { statusId: target.id, comment },
        at: now,
      },
    ];
    if (target.id !== current.id) {
      // Reports (burndown, progress) read status moves from these entries.
      rows.push({
        actorId: user.id,
        action: 'task.status_changed',
        entityType: 'task',
        entityId: task._id,
        projectId: task.projectId,
        before: { statusId: current.id },
        after: { statusId: target.id },
        at: now,
      });
    }
    await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertMany(rows, { session });
    if (comment) {
      await tx.collection<Omit<CommentDoc, '_id'>>(COLLECTIONS.comments).insertOne(
        {
          taskId: task._id,
          authorId: user.id,
          body: `${decision === 'approve' ? 'Approved' : 'Rejected'}: ${comment}`,
          createdAt: now,
        },
        { session },
      );
    }
    return true;
  });
  if (!saved) {
    return 'Someone else changed this ticket. Reload and try again.';
  }
  if (target.id !== current.id) {
    // Approving into Done pays the close credits; rejecting out of Done (not normally possible) takes them back.
    await safelyAward('approval', () =>
      creditStatusChange({
        task,
        fromStatusId: current.id,
        toStatusId: target.id,
        doneIds: new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id)),
        at: now,
      }),
    );
  }

  await notify({
    type: decision === 'approve' ? 'approved' : 'rejected',
    actorId: user.id,
    recipients: new Set([...audienceOf(task), decided.requestedBy]),
    projectId: task.projectId,
    task,
    detail: target.id !== current.id ? target.name : null,
    excerpt: comment ? comment.slice(0, 300) : null,
  });
  if (nextStep) {
    await notifyApprovalNeeded({ actorId: user.id, task, project, statusName: target.name });
  }
  if (task.type === 'subtask' && task.parentId && target.category === 'done') {
    await notifyIfReadyToClose(user.id, task.parentId, project);
  }
  await watchTask(task._id, [user.id]);
  if (target.id !== current.id) {
    announce({
      kind: 'status',
      actorId: user.id,
      projectId: task.projectId,
      task,
      from: current.name,
      to: target.name,
      done: target.category === 'done',
    });
  }
  return null;
}

export interface ApprovalInboxRow {
  taskCode: string;
  title: string;
  type: TaskType;
  projectCode: string;
  projectName: string;
  status: string;
  /** Where Approve sends it, or null when the status is the last one. */
  approveTo: string | null;
  rejectTo: string;
  assignee: PersonRef | null;
  requestedBy: PersonRef | null;
  waitingSince: Date;
  /** The user sent it for approval, so they can't decide it. */
  own: boolean;
}

export interface ApprovalInbox {
  rows: ApprovalInboxRow[];
  /** Approval statuses in the projects the user approves for; 0 means approvals aren't set up there. */
  approvalStatuses: number;
}

/**
 * Tickets waiting for approval in the projects the user approves for (every project for a Manager, their own
 * projects for a Scrum Master), longest-waiting first.
 */
export async function getApprovalInbox(user: SessionUser): Promise<ApprovalInbox> {
  const db = await getDb();
  const projects = (
    await db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .find(
        { template: { $exists: true }, status: { $nin: ['archived', 'closed'] } },
        { projection: { projectCode: 1, name: 1, statuses: 1, scrumMasterIds: 1 } },
      )
      .toArray()
  ).filter((project) => runsProject(user, { scrumMasterIds: project.scrumMasterIds ?? [] }));

  const approvalStatuses = projects.reduce(
    (sum, project) => sum + project.statuses.filter((status) => status.requiresApproval).length,
    0,
  );
  const wanted = projects.flatMap((project) =>
    project.statuses
      .filter((status) => status.requiresApproval)
      .map((status) => ({ projectId: project._id, statusId: status.id })),
  );
  if (wanted.length === 0) {
    return { rows: [], approvalStatuses };
  }

  const candidates = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find(
      { $or: wanted.map((item) => ({ projectId: item.projectId as ObjectId, statusId: item.statusId })) },
      {
        projection: {
          taskCode: 1,
          title: 1,
          type: 1,
          projectId: 1,
          statusId: 1,
          assigneeId: 1,
          approval: 1,
          updatedAt: 1,
        },
      },
    )
    .toArray();
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  const waiting = candidates.filter((task) => {
    const project = projectById.get(task.projectId.toHexString());
    return project ? isAwaitingApproval(task, project.statuses) : false;
  });
  const people = await peopleById(
    waiting.flatMap((task) => [task.assigneeId, pendingApproval(task)?.requestedBy ?? null]),
  );

  const rows = waiting
    .map((task): ApprovalInboxRow => {
      const project = projectById.get(task.projectId.toHexString())!;
      const pending = pendingApproval(task);
      return {
        taskCode: task.taskCode,
        title: task.title,
        type: task.type,
        projectCode: project.projectCode,
        projectName: project.name,
        status: project.statuses.find((status) => status.id === task.statusId)?.name ?? '',
        approveTo: statusAfterApproval(project.statuses, task.statusId)?.name ?? null,
        rejectTo: statusAfterRejection(project.statuses, task).name,
        assignee: task.assigneeId ? (people.get(task.assigneeId) ?? null) : null,
        requestedBy: pending ? (people.get(pending.requestedBy) ?? null) : null,
        waitingSince: pending?.requestedAt ?? task.updatedAt,
        own: pending?.requestedBy === user.id,
      };
    })
    .sort((a, b) => +a.waitingSince - +b.waitingSince);
  return { rows, approvalStatuses };
}

/** How many tickets wait for this user's decision (their own requests left out), for the sidebar badge. */
export async function countApprovalsFor(user: SessionUser): Promise<number> {
  if (user.role !== 'manager' && user.role !== 'scrum_master') {
    return 0;
  }
  return (await getApprovalInbox(user)).rows.filter((row) => !row.own).length;
}
