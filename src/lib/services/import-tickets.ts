import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, TaskDoc } from '@/lib/db/types';
import { listActivePeople, type Person } from '@/lib/authx/directory';
import { IMPORT_COLUMNS, type ImportColumnKey } from '@/lib/import/columns';
import { toIsoDay, type ImportRow } from '@/lib/import/read-file';
import { notify, notifyAssignment } from '@/lib/services/notifications';
import { announce } from '@/lib/services/teams';
import { PRIORITY_LABELS, TASK_PRIORITIES, TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { CREATABLE_TYPES } from '@/lib/tasks/creatable';
import { formatDueDate } from '@/lib/tasks/due-date';
import { EDIT_VALUE } from '@/lib/tasks/editable';
import { buildTaskKey } from '@/lib/tasks/task-key';

/** One row as the preview shows it. */
export interface ImportPreviewRow {
  row: number;
  type: string;
  title: string;
  priority: string;
  assignee: string;
  epic: string;
  storyPoints: string;
  dueDate: string;
  labels: string;
  errors: string[];
  warnings: string[];
}

type NewTicket = Pick<
  TaskDoc,
  | '_id'
  | 'title'
  | 'priority'
  | 'description'
  | 'acceptanceCriteria'
  | 'assigneeId'
  | 'epicId'
  | 'storyPoints'
  | 'dueDate'
  | 'labels'
> & { type: (typeof CREATABLE_TYPES)[number] };

export interface CheckedImport {
  preview: ImportPreviewRow[];
  /** Null while any row has an error: a file is imported whole or not at all. */
  tickets: NewTicket[] | null;
}

const EPIC_KEY = /^P\d+-\d{4,}(?=\s|$)/i;
const lower = (text: string) => text.trim().toLowerCase();

/** A project tickets can be added to, or null. */
export async function findImportProject(projectCode: string): Promise<ProjectDoc | null> {
  return (await getDb())
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true }, status: { $ne: 'archived' } });
}

/** How a person appears in the sample file's dropdown. */
const personChoice = (person: Pick<Person, 'id' | 'name'>) => `${person.name} (${person.id})`;

/** Dropdown choices for a project's sample workbook. */
export async function getSampleOptions(project: ProjectDoc): Promise<{ people: string[]; epics: string[] }> {
  const [people, epics] = await Promise.all([listActivePeople(), listEpics(project)]);
  return {
    people: people.map(personChoice),
    epics: epics.map((epic) => `${epic.taskCode} ${epic.title}`),
  };
}

async function listEpics(project: ProjectDoc) {
  return (await getDb())
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find({ projectId: project._id, type: 'epic' }, { projection: { taskCode: 1, title: 1 } })
    .sort({ seq: 1 })
    .toArray();
}

/** Every way to name a person → their id, or null when two people share it. */
function peopleIndex(people: Person[]): Map<string, Person | null> {
  const index = new Map<string, Person | null>();
  for (const person of people) {
    for (const name of new Set([person.id, person.email, personChoice(person), person.name].map(lower))) {
      if (name) {
        index.set(name, index.has(name) ? null : person);
      }
    }
  }
  return index;
}

/** Checks every row by the same rules as the create form and the ticket page, collecting all the problems at once. */
export async function checkImport(project: ProjectDoc, rows: ImportRow[], today: Date): Promise<CheckedImport> {
  const db = await getDb();
  const titles = [...new Set(rows.map((row) => row.cells.title).filter(Boolean))];
  const [people, epics, sameTitle] = await Promise.all([
    listActivePeople(),
    listEpics(project),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { projectId: project._id, title: { $in: titles } },
        { projection: { taskCode: 1, title: 1 }, collation: { locale: 'en', strength: 2 } },
      )
      .toArray(),
  ]);
  const personByName = peopleIndex(people);
  const existingByTitle = new Map(sameTitle.map((task) => [lower(task.title), task.taskCode]));

  // Ids are chosen now so a row can point at an epic further down the same file.
  const idByRow = new Map(rows.map((row) => [row.row, new ObjectId()]));
  const epicByKey = new Map(epics.map((epic) => [epic.taskCode.toUpperCase(), epic._id]));
  const epicsByTitle = new Map<string, ObjectId[]>();
  const addEpic = (title: string, id: ObjectId) =>
    epicsByTitle.set(lower(title), [...(epicsByTitle.get(lower(title)) ?? []), id]);
  epics.forEach((epic) => addEpic(epic.title, epic._id));
  rows
    .filter((row) => lower(row.cells.type) === 'epic')
    .forEach((row) => addEpic(row.cells.title, idByRow.get(row.row)!));

  const firstRowByTitle = new Map<string, number>();
  const tickets: NewTicket[] = [];
  const preview = rows.map(({ row, cells }): ImportPreviewRow => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const headerOf = (key: ImportColumnKey) => IMPORT_COLUMNS.find((column) => column.key === key)!.header;
    const fail = (key: ImportColumnKey, message: string) => {
      errors.push(`${headerOf(key)}: ${message}`);
    };
    for (const column of IMPORT_COLUMNS) {
      if (column.required && !cells[column.key]) {
        fail(column.key, 'required.');
      }
    }
    /** Runs a field's own rule on the cell; an empty required cell was already reported. */
    const parse = <T>(
      key: ImportColumnKey,
      rule: {
        safeParse: (
          value: string,
        ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
      },
      value = cells[key],
    ): T | null => {
      const result = rule.safeParse(value);
      if (result.success) {
        return result.data;
      }
      if (cells[key]) {
        fail(key, result.error.issues[0]?.message ?? 'Not valid.');
      }
      return null;
    };

    const type = CREATABLE_TYPES.find((value) => lower(TASK_TYPE_LABELS[value]) === lower(cells.type)) ?? null;
    if (cells.type && !type) {
      fail('type', `“${cells.type}” isn’t a type. Use Story, Bug, Spike or Epic.`);
    }
    const priority = TASK_PRIORITIES.find((value) => lower(PRIORITY_LABELS[value]) === lower(cells.priority)) ?? null;
    if (cells.priority && !priority) {
      fail('priority', `“${cells.priority}” isn’t a priority. Use Low, Medium, High or Urgent.`);
    }
    const title = parse('title', EDIT_VALUE.title);
    const description = parse('description', EDIT_VALUE.description);
    const acceptanceCriteria = parse('acceptanceCriteria', EDIT_VALUE.acceptanceCriteria);
    const storyPoints = parse('storyPoints', EDIT_VALUE.storyPoints);
    const labels = parse('labels', EDIT_VALUE.labels);
    const dueDate = parse('dueDate', EDIT_VALUE.dueDate, toIsoDay(cells.dueDate));

    const person = cells.assignee ? personByName.get(lower(cells.assignee)) : undefined;
    if (cells.assignee && person === undefined) {
      fail('assignee', `“${cells.assignee}” isn’t someone with access to Cadence.`);
    } else if (person === null) {
      fail('assignee', `More than one person is called “${cells.assignee}”. Use their email or employee ID.`);
    }

    let epicId: ObjectId | null = null;
    if (type === 'epic') {
      if (cells.epic) {
        fail('epic', 'an epic can’t be inside another epic. Leave it empty.');
      }
      if (cells.storyPoints) {
        fail('storyPoints', 'epics don’t have story points. Leave it empty.');
      }
    } else if (cells.epic) {
      const key = EPIC_KEY.exec(cells.epic)?.[0].toUpperCase();
      const matches = key ? [epicByKey.get(key)].filter((id) => id !== undefined) : epicsByTitle.get(lower(cells.epic));
      if (!matches || matches.length === 0) {
        fail('epic', `“${cells.epic}” isn’t an epic in ${project.projectCode} or in this file.`);
      } else if (matches.length > 1) {
        fail('epic', `More than one epic is called “${cells.epic}”. Use its key.`);
      } else {
        epicId = matches[0]!;
      }
    }

    if (title) {
      const existing = existingByTitle.get(lower(title));
      const earlier = firstRowByTitle.get(lower(title));
      if (existing) {
        warnings.push(`${existing} already has this summary.`);
      }
      if (earlier) {
        warnings.push(`Same summary as row ${earlier}.`);
      } else {
        firstRowByTitle.set(lower(title), row);
      }
    }
    if (dueDate && dueDate < today) {
      warnings.push('The due date has passed.');
    }

    if (errors.length === 0 && type && priority && title) {
      tickets.push({
        _id: idByRow.get(row)!,
        type,
        title,
        priority,
        description: description ?? '',
        acceptanceCriteria: acceptanceCriteria ?? '',
        assigneeId: person?.id ?? null,
        epicId,
        storyPoints,
        dueDate,
        labels: labels ?? [],
      });
    }
    return {
      row,
      type: type ? TASK_TYPE_LABELS[type] : cells.type,
      title: cells.title,
      priority: priority ? PRIORITY_LABELS[priority] : cells.priority,
      assignee: person?.name ?? cells.assignee,
      epic: cells.epic,
      storyPoints: cells.storyPoints,
      dueDate: dueDate ? formatDueDate(dueDate) : cells.dueDate,
      labels: labels ? labels.join(', ') : cells.labels,
      errors,
      warnings,
    };
  });
  return { preview, tickets: tickets.length === rows.length ? tickets : null };
}

/**
 * Creates all the tickets in the project's backlog, in file order, in one transaction: all of them or none.
 * Each assignee then gets one notification however many tickets they were given, and Teams gets one post.
 */
export async function createImportedTickets(input: {
  actorId: string;
  project: ProjectDoc;
  tickets: NewTicket[];
}): Promise<{ firstCode: string; lastCode: string }> {
  const { actorId, project, tickets } = input;
  const statusId = [...project.statuses].sort((a, b) => a.order - b.order)[0]?.id ?? 'todo';
  const now = new Date();

  const created = await inTransaction(async (session, db) => {
    // Reserves a run of numbers at once, so tickets created meanwhile get later ones.
    const counted = await db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .findOneAndUpdate(
        { _id: project._id, status: { $ne: 'archived' } },
        { $inc: { taskCounter: tickets.length } },
        { returnDocument: 'after', session },
      );
    if (!counted) {
      throw new Error(`Project ${project.projectCode} is gone or archived`);
    }
    const firstSeq = Number(counted.taskCounter) - tickets.length + 1;
    const docs = tickets.map((ticket, index): TaskDoc => {
      const seq = firstSeq + index;
      return {
        ...ticket,
        projectId: project._id,
        taskCode: buildTaskKey(project.projectNumber, seq),
        seq,
        parentId: null,
        statusId,
        reporterId: actorId,
        watcherIds: [...new Set([actorId, ticket.assigneeId].filter((id): id is string => Boolean(id)))],
        releaseId: null,
        sprintId: null,
        ...(ticket.type === 'epic' ? { releaseIds: [] } : {}),
        order: seq,
        createdAt: now,
        updatedAt: now,
      };
    });
    await db.collection<TaskDoc>(COLLECTIONS.tasks).insertMany(docs, { session });
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertMany(
      docs.map((doc) => ({
        actorId,
        action: 'task.created' as const,
        entityType: 'task' as const,
        entityId: doc._id,
        projectId: project._id,
        before: null,
        after: { taskCode: doc.taskCode, type: doc.type },
        at: now,
      })),
      { session },
    );
    return docs;
  });

  const byAssignee = Map.groupBy(created, (doc) => doc.assigneeId);
  await Promise.all(
    [...byAssignee].map(async ([assigneeId, docs]) => {
      if (!assigneeId) {
        return;
      }
      if (docs.length === 1) {
        await notifyAssignment({ actorId, task: docs[0]!, from: null, to: assigneeId });
        return;
      }
      await notify({
        type: 'assigned',
        actorId,
        recipients: [assigneeId],
        projectId: project._id,
        subject: `${docs.length} tickets in ${project.name}`,
        excerpt:
          docs
            .map((doc) => doc.taskCode)
            .slice(0, 10)
            .join(', ') + (docs.length > 10 ? ' …' : ''),
        href: `/projects/${project.projectCode}/backlog`,
      });
    }),
  );
  if (created.length === 1) {
    const [only] = created;
    announce({ kind: 'created', actorId, projectId: project._id, task: only!, assigneeId: only!.assigneeId });
  } else {
    announce({
      kind: 'imported',
      actorId,
      projectId: project._id,
      count: created.length,
      codes: `${created[0]!.taskCode} to ${created.at(-1)!.taskCode}`,
    });
  }
  return { firstCode: created[0]!.taskCode, lastCode: created.at(-1)!.taskCode };
}
