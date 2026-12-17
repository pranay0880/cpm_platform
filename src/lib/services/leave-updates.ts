import 'server-only';
import { after } from 'next/server';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { LeaveDoc, ProjectDoc, TaskDoc } from '@/lib/db/types';
import { findPeople } from '@/lib/authx/directory';
import { formatDueDate } from '@/lib/tasks/due-date';
import { announce } from '@/lib/services/teams';
import { notify } from '@/lib/services/notifications';
import { LEAVE_TYPE_LABELS } from '@/lib/leave/rules';

/** Bell notifications per project, so a long leave can't flood anyone. */
const MAX_TICKET_NOTICES = 20;

function leaveDates(leave: Pick<LeaveDoc, 'startDate' | 'endDate'>): string {
  return leave.startDate.getTime() === leave.endDate.getTime()
    ? formatDueDate(leave.startDate)
    : `${formatDueDate(leave.startDate)} – ${formatDueDate(leave.endDate)}`;
}

/**
 * After leave is added or removed: posts it to the Teams channel of every active project the person has work in or
 * is a Scrum Master of (when the channel has the "Leave" event on), and, when added, tells the person and the
 * project's Scrum Masters about each ticket of theirs due during the leave. Runs after the response; never throws.
 */
export function leaveUpdated(kind: 'added' | 'removed', leave: LeaveDoc, actorId: string): void {
  const run = () => sendUpdates(kind, leave, actorId).catch((cause) => console.error('leave updates failed', cause));
  try {
    after(run);
  } catch {
    void run();
  }
}

async function sendUpdates(kind: 'added' | 'removed', leave: LeaveDoc, actorId: string): Promise<void> {
  const db = await getDb();
  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  const [withWork, runs] = await Promise.all([
    tasks.distinct('projectId', { assigneeId: leave.personId, type: { $exists: true } }),
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .distinct('_id', { template: { $exists: true }, scrumMasterIds: leave.personId }),
  ]);
  const ids = [...new Map([...withWork, ...runs].map((id: ObjectId) => [id.toHexString(), id])).values()];
  if (ids.length === 0) {
    return;
  }
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find(
      { _id: { $in: ids }, template: { $exists: true }, status: { $nin: ['archived', 'closed'] } },
      { projection: { projectCode: 1, statuses: 1, scrumMasterIds: 1 } },
    )
    .toArray();

  const dueDuring =
    kind === 'added'
      ? await tasks
          .find(
            {
              projectId: { $in: projects.map((project) => project._id) },
              assigneeId: leave.personId,
              type: { $exists: true },
              dueDate: { $gte: leave.startDate, $lte: leave.endDate },
            },
            { projection: { taskCode: 1, title: 1, dueDate: 1, statusId: 1, projectId: 1 } },
          )
          .sort({ dueDate: 1 })
          .toArray()
      : [];

  const dates = leaveDates(leave);
  const description = leave.note ? `${LEAVE_TYPE_LABELS[leave.type]}: ${leave.note}` : LEAVE_TYPE_LABELS[leave.type];
  const personName = (await findPeople([leave.personId])).get(leave.personId)?.name ?? 'Someone';
  const month = leave.startDate.toISOString().slice(0, 7);

  for (const project of projects) {
    const doneIds = new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id));
    const due = dueDuring.filter((task) => task.projectId.equals(project._id) && !doneIds.has(task.statusId));

    announce({
      kind: kind === 'added' ? 'leave_added' : 'leave_removed',
      actorId,
      projectId: project._id,
      personId: leave.personId,
      dates,
      leave: description,
      dueTasks: due.map((task) => ({ taskCode: task.taskCode, title: task.title, due: formatDueDate(task.dueDate!) })),
      href: `/calendar?month=${month}&scope=all&project=${project.projectCode}`,
    });

    for (const task of due.slice(0, MAX_TICKET_NOTICES)) {
      await notify({
        type: 'due_during_leave',
        actorId,
        recipients: [leave.personId, ...(project.scrumMasterIds ?? [])],
        projectId: project._id,
        task,
        detail: `${personName} is on leave ${dates}`,
      });
    }
  }
}
