import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { NotificationDoc, NotificationType, ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import type { UserRole } from '@/lib/auth/roles';
import { companyToday } from '@/lib/sprints/next';
import { formatDueDate } from '@/lib/tasks/due-date';
import { activeAppUserIds, findPeople, listActivePeople } from '@/lib/authx/directory';
import { formatDateTime } from '@/lib/format';
import { emailNotifications } from '@/lib/services/notification-email';

/** Read notifications are deleted this long after they were read (TTL index). */
const KEEP_READ_DAYS = 90;
const SECONDS_PER_DAY = 24 * 60 * 60;

async function notifications() {
  return (await getDb()).collection<NotificationDoc>(COLLECTIONS.notifications);
}

let indexes: Promise<unknown> | null = null;

/** Creates the indexes once per server process. */
function ensureIndexes(): Promise<unknown> {
  indexes ??= (async () => {
    const collection = await notifications();
    await Promise.all([
      collection.createIndex({ recipientId: 1, readAt: 1, createdAt: -1 }),
      collection.createIndex({ readAt: 1 }, { expireAfterSeconds: KEEP_READ_DAYS * SECONDS_PER_DAY }),
      collection.createIndex(
        { dedupeKey: 1 },
        { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } },
      ),
    ]);
  })().catch((cause) => {
    indexes = null;
    throw cause;
  });
  return indexes;
}

export interface NotifyInput {
  type: NotificationType;
  /** Who did it. Never notified about their own action. */
  actorId: string | null;
  recipients: Iterable<string | null | undefined>;
  projectId: ObjectId | null;
  task?: Pick<TaskDoc, '_id' | 'taskCode' | 'title'> | null;
  /** Defaults to "<taskCode> <title>" when a task is given. */
  subject?: string | null;
  detail?: string | null;
  excerpt?: string | null;
  /** Defaults to the task page. */
  href?: string;
}

/**
 * Sends one notification to each recipient: skips the actor, duplicates and people without access.
 * Never throws: a failed notification must not undo or fail the change that caused it.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const wanted = new Set([...input.recipients].filter((id): id is string => Boolean(id) && id !== input.actorId));
    if (wanted.size === 0) {
      return;
    }
    const recipients = await activeAppUserIds(wanted);
    if (recipients.size === 0) {
      return;
    }
    await ensureIndexes();
    const now = new Date();
    const task = input.task ?? null;
    const base = {
      actorId: input.actorId,
      type: input.type,
      projectId: input.projectId,
      taskId: task?._id ?? null,
      subject: input.subject ?? (task ? `${task.taskCode} ${task.title}` : null),
      detail: input.detail ?? null,
      excerpt: input.excerpt ?? null,
      href: input.href ?? (task ? `/tasks/${task.taskCode}` : '/notifications'),
      readAt: null,
      createdAt: now,
    };
    const docs: NotificationDoc[] = [...recipients].map((recipientId) => ({
      ...base,
      _id: new ObjectId(),
      recipientId,
    }));
    await (await notifications()).insertMany(docs);
    emailNotifications(docs);
  } catch (cause) {
    console.error('notify failed', input.type, cause);
  }
}

/** Adds people to a task's watchers, who then hear about its comments and status changes. */
export async function watchTask(taskId: ObjectId, people: Iterable<string | null | undefined>): Promise<void> {
  const ids = [...new Set([...people].filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) {
    return;
  }
  try {
    await (
      await getDb()
    )
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .updateOne({ _id: taskId }, { $addToSet: { watcherIds: { $each: ids } } });
  } catch (cause) {
    console.error('watchTask failed', cause);
  }
}

/** Everyone who should hear about a task: reporter, assignee and watchers. */
export function audienceOf(task: Pick<TaskDoc, 'reporterId' | 'assigneeId' | 'watcherIds'>): Set<string> {
  return new Set(
    [task.reporterId, task.assigneeId, ...(task.watcherIds ?? [])].filter((id): id is string => Boolean(id)),
  );
}

/**
 * A notification ready to show. The event type is shown as an icon badge, so there is no verb text:
 * just who, what (the subject), and a short note only where a detail matters ("→ Done").
 */
export interface NotificationView {
  id: string;
  type: NotificationType;
  actor: { id: string; name: string; avatar: string | null } | null;
  subject: string | null;
  /** A short detail line, e.g. "→ Done" or "Due tomorrow"; null when the badge and quote say it all. */
  note: string | null;
  excerpt: string | null;
  href: string;
  /** e.g. "16 Dec 2026, 16:53". */
  when: string;
  at: string;
  unread: boolean;
}

function noteFor(doc: NotificationDoc): string | null {
  const detail = doc.detail ?? '';
  switch (doc.type) {
    case 'assigned':
      return 'Assigned to you';
    case 'unassigned':
      return 'Unassigned from you';
    case 'status_changed':
      return `→ ${detail}`;
    case 'approval_needed':
      return `→ ${detail} · needs your approval`;
    case 'approved':
      return detail ? `Approved · → ${detail}` : 'Approved';
    case 'rejected':
      return detail ? `Rejected · back to ${detail}` : 'Rejected';
    case 'ready_to_close':
      return 'All sub-tasks done · ready to close';
    case 'sprint_started':
      return detail ? `Sprint started · ${detail}` : 'Sprint started';
    case 'sprint_completed':
      return detail ? `Sprint completed · ${detail}` : 'Sprint completed';
    case 'due_soon':
      return `Due ${detail}`;
    case 'overdue':
      return `Overdue · was due ${detail}`;
    case 'sprint_ending':
      return 'Sprint ends today · complete it from the Backlog';
    case 'sprint_overdue':
      return `Sprint ${detail} overdue · complete it from the Backlog`;
    case 'poker_started':
      return detail ? `Planning poker · ${detail} · join to vote` : 'Planning poker · join to vote';
    case 'due_during_leave':
      return detail ? `Due during leave · ${detail}` : 'Due while its assignee is on leave';
    default:
      // Mentions and comments: the badge and the quoted comment say what happened.
      return null;
  }
}

async function toViews(docs: NotificationDoc[]): Promise<NotificationView[]> {
  const people = await findPeople(docs.map((doc) => doc.actorId));
  return docs.map((doc) => {
    const person = doc.actorId ? people.get(doc.actorId) : undefined;
    return {
      id: doc._id.toHexString(),
      type: doc.type,
      actor: doc.actorId ? { id: doc.actorId, name: person?.name ?? 'Someone', avatar: person?.avatar ?? null } : null,
      subject: doc.subject,
      note: noteFor(doc),
      excerpt: doc.excerpt,
      href: doc.href,
      when: formatDateTime(doc.createdAt),
      at: doc.createdAt.toISOString(),
      unread: doc.readAt === null,
    };
  });
}

/** The person's newest notifications, unread and read. */
export async function listNotifications(recipientId: string, limit: number): Promise<NotificationView[]> {
  const docs = await (await notifications()).find({ recipientId }).sort({ createdAt: -1 }).limit(limit).toArray();
  return toViews(docs);
}

export async function countUnread(recipientId: string): Promise<number> {
  return (await notifications()).countDocuments({ recipientId, readAt: null });
}

/** Marks one notification (only if it is the person's own), or all of theirs when id is omitted. */
export async function markRead(recipientId: string, id?: string): Promise<void> {
  if (id !== undefined && !ObjectId.isValid(id)) {
    return;
  }
  await ensureIndexes();
  await (
    await notifications()
  ).updateMany(
    { recipientId, readAt: null, ...(id ? { _id: new ObjectId(id) } : {}) },
    { $set: { readAt: new Date() } },
  );
}

/**
 * After a task's assignee changes (or a task is created with one): "Assigned to you" for the new
 * assignee, "Unassigned from you" for the previous one, and the new assignee starts watching it.
 */
export async function notifyAssignment(input: {
  actorId: string;
  task: Pick<TaskDoc, '_id' | 'taskCode' | 'title' | 'projectId'>;
  from: string | null;
  to: string | null;
}): Promise<void> {
  const { actorId, task, from, to } = input;
  if (from === to) {
    return;
  }
  await notify({ type: 'assigned', actorId, recipients: [to], projectId: task.projectId, task });
  await notify({ type: 'unassigned', actorId, recipients: [from], projectId: task.projectId, task });
  await watchTask(task._id, [to]);
}

/**
 * After a task moves to another status:
 * - "→ <status>" to its reporter, assignee and watchers;
 * - if the new status requires approval, "needs your approval" to the project's approvers instead (approversOf);
 * - if it was the last open sub-task of its parent, "ready to close" to the people who may close the
 *   parent (canMoveToDone): the project's Scrum Masters, or every active Manager when it has none.
 */
export async function notifyStatusChange(input: {
  actorId: string;
  task: TaskDoc;
  project: Pick<ProjectDoc, '_id' | 'statuses' | 'scrumMasterIds'>;
  statusId: string;
}): Promise<void> {
  const { actorId, task, project, statusId } = input;
  const status = project.statuses.find((item) => item.id === statusId);
  if (!status) {
    return;
  }

  try {
    let approvers = new Set<string>();
    if (status.requiresApproval) {
      approvers = await notifyApprovalNeeded({ actorId, task, project, statusName: status.name });
    }
    // Approvers already heard about it, with the approval wording.
    await notify({
      type: 'status_changed',
      actorId,
      recipients: [...audienceOf(task)].filter((id) => !approvers.has(id)),
      projectId: task.projectId,
      task,
      detail: status.name,
    });

    if (task.type === 'subtask' && task.parentId && status.category === 'done') {
      await notifyIfReadyToClose(actorId, task.parentId, project);
    }
  } catch (cause) {
    console.error('notifyStatusChange failed', cause);
  }
}

/** "Needs your approval" to the project's approvers. Returns who they are (the actor excluded by notify()). */
export async function notifyApprovalNeeded(input: {
  actorId: string;
  task: TaskDoc;
  project: Pick<ProjectDoc, 'scrumMasterIds'>;
  statusName: string;
}): Promise<Set<string>> {
  const { actorId, task, project, statusName } = input;
  const approvers = new Set(await approversOf(project));
  await notify({
    type: 'approval_needed',
    actorId,
    recipients: approvers,
    projectId: task.projectId,
    task,
    detail: statusName,
  });
  return approvers;
}

/** After a sub-task reaches Done: "ready to close" to whoever closes its parent, once every sub-task is done. */
export async function notifyIfReadyToClose(
  actorId: string,
  parentId: ObjectId,
  project: Pick<ProjectDoc, 'statuses' | 'scrumMasterIds'>,
): Promise<void> {
  const doneIds = project.statuses.filter((item) => item.category === 'done').map((item) => item.id);
  const tasks = (await getDb()).collection<TaskDoc>(COLLECTIONS.tasks);
  const parent = await tasks.findOne({ _id: parentId });
  if (!parent || doneIds.includes(parent.statusId)) {
    return;
  }
  const open = await tasks.countDocuments({ parentId, statusId: { $nin: doneIds } }, { limit: 1 });
  if (open > 0) {
    return;
  }
  const closers = await closersOf(project);
  await notify({
    type: 'ready_to_close',
    actorId,
    recipients: closers,
    projectId: parent.projectId,
    task: parent,
  });
}

/**
 * Who can approve tickets in a project (canApprove): every active Manager plus the project's Scrum Masters who
 * still hold the role.
 */
export async function approversOf(project: Pick<ProjectDoc, 'scrumMasterIds'>): Promise<string[]> {
  const listed = new Set(project.scrumMasterIds ?? []);
  return (await listActivePeople())
    .filter((person) => person.role === 'manager' || (person.role === 'scrum_master' && listed.has(person.id)))
    .map((person) => person.id);
}

/**
 * Who is told to close tickets and complete sprints in a project: its Scrum Masters (only those who still hold
 * the role, as runsProject requires), or every Manager if it has none.
 */
async function closersOf(project: Pick<ProjectDoc, 'scrumMasterIds'>): Promise<string[]> {
  const people = await listActivePeople();
  const listed = new Set(project.scrumMasterIds ?? []);
  const scrumMasters = people
    .filter((person) => person.role === 'scrum_master' && listed.has(person.id))
    .map((person) => person.id);
  return scrumMasters.length > 0
    ? scrumMasters
    : people.filter((person) => person.role === 'manager').map((person) => person.id);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Reminders are looked for at most this often per person (per server process). */
const REMINDER_CHECK_MS = 15 * 60 * 1000;
const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const lastReminderCheck = new Map<string, number>();

type Reminder = Omit<NotificationDoc, '_id' | 'dedupeKey'> & { dedupeKey: string };

/**
 * Creates today's reminders for one person, each at most once per day (dedupeKey + unique index):
 * - assigned tickets due today or tomorrow ("Due today") and overdue ones ("Overdue", daily);
 * - for whoever completes sprints (closersOf), active sprints whose last day is today or has passed.
 * Called when the bell checks the unread count, and for everyone by the daily job (/api/cron/reminders),
 * so due-date emails arrive in the morning even if the person has not opened the app. Never throws.
 */
export async function ensureReminders(user: { id: string; role: UserRole }, now: Date): Promise<void> {
  const last = lastReminderCheck.get(user.id);
  if (last !== undefined && now.getTime() - last < REMINDER_CHECK_MS) {
    return;
  }
  lastReminderCheck.set(user.id, now.getTime());

  try {
    const db = await getDb();
    const today = companyToday(now, APP_TIME_ZONE);
    const day = today.toISOString().slice(0, 10);
    const base = { recipientId: user.id, actorId: null, excerpt: null, readAt: null, createdAt: now };
    const reminders: Reminder[] = [];

    // Tickets: due today/tomorrow, or overdue, and not done.
    const tasks = await db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { assigneeId: user.id, dueDate: { $ne: null, $lte: new Date(today.getTime() + DAY_MS) } },
        { projection: { taskCode: 1, title: 1, projectId: 1, statusId: 1, dueDate: 1 } },
      )
      .toArray();
    if (tasks.length > 0) {
      const projects = await db
        .collection<ProjectDoc>(COLLECTIONS.projects)
        .find({ _id: { $in: tasks.map((task) => task.projectId) } }, { projection: { statuses: 1 } })
        .toArray();
      const doneByProject = new Map(
        projects.map((project) => [
          project._id.toHexString(),
          new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id)),
        ]),
      );
      for (const task of tasks) {
        if (!task.dueDate || doneByProject.get(task.projectId.toHexString())?.has(task.statusId)) {
          continue;
        }
        const overdue = task.dueDate.getTime() < today.getTime();
        reminders.push({
          ...base,
          type: overdue ? 'overdue' : 'due_soon',
          projectId: task.projectId,
          taskId: task._id,
          subject: `${task.taskCode} ${task.title}`,
          detail: overdue
            ? formatDueDate(task.dueDate)
            : task.dueDate.getTime() === today.getTime()
              ? 'today'
              : 'tomorrow',
          href: `/tasks/${task.taskCode}`,
          dedupeKey: `${overdue ? 'overdue' : 'due'}:${task._id.toHexString()}:${day}`,
        });
      }
    }

    // Sprints that reached or passed their last day, for the people who complete them.
    if (user.role === 'manager' || user.role === 'scrum_master') {
      const sprints = await db
        .collection<SprintDoc>(COLLECTIONS.sprints)
        .find({ state: 'active', endDate: { $ne: null, $lte: today } })
        .toArray();
      for (const sprint of sprints) {
        const project = await db
          .collection<ProjectDoc>(COLLECTIONS.projects)
          .findOne({ _id: sprint.projectId }, { projection: { projectCode: 1, scrumMasterIds: 1 } });
        if (!project || !sprint.endDate || !(await closersOf(project)).includes(user.id)) {
          continue;
        }
        const late = Math.round((today.getTime() - sprint.endDate.getTime()) / DAY_MS);
        const type = late === 0 ? 'sprint_ending' : 'sprint_overdue';
        reminders.push({
          ...base,
          type,
          projectId: project._id,
          taskId: null,
          subject: sprint.name,
          detail: late === 0 ? null : `${late} ${late === 1 ? 'day' : 'days'}`,
          href: `/projects/${project.projectCode}/backlog`,
          dedupeKey: `${type}:${sprint._id.toHexString()}:${day}`,
        });
      }
    }

    if (reminders.length > 0) {
      await ensureIndexes();
      const written = await (
        await notifications()
      ).bulkWrite(
        reminders.map((reminder) => ({
          updateOne: {
            filter: { dedupeKey: reminder.dedupeKey },
            update: { $setOnInsert: reminder },
            upsert: true,
          },
        })),
        { ordered: false },
      );
      // Only reminders created just now (not ones already sent today) are emailed.
      emailNotifications(
        Object.entries(written.upsertedIds).map(
          ([index, id]) => ({ ...reminders[Number(index)], _id: id }) as NotificationDoc,
        ),
      );
    }
  } catch (cause) {
    // Try again at the next check instead of waiting 15 minutes.
    lastReminderCheck.delete(user.id);
    console.error('ensureReminders failed', cause);
  }
}
