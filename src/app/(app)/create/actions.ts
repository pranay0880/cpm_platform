'use server';

import { PERSON_ID_PATTERN } from '@/lib/people/person-id';
import { redirect } from 'next/navigation';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canCreateProject, canCreateWorkItem } from '@/lib/auth/permissions';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ReleaseDoc, TaskDoc } from '@/lib/db/types';
import { isActiveAppUser } from '@/lib/authx/directory';
import { notifyAssignment } from '@/lib/services/notifications';
import { announce } from '@/lib/services/teams';
import { PROJECT_TEMPLATES, TASK_PRIORITIES } from '@/lib/tasks/constants';
import { buildTaskKey } from '@/lib/tasks/task-key';
import { DEFAULT_STATUSES, PROJECT_CODE_PATTERN, PROJECT_NUMBER_COUNTER_ID } from '@/lib/projects/defaults';
import { CREATABLE_TYPES } from '@/lib/tasks/creatable';
import { dueDateValue } from '@/lib/tasks/due-date';

export interface CreateState {
  error?: string;
  /** Field name → message, shown next to the field. */
  fieldErrors?: Record<string, string>;
  /** What the user typed, so the form keeps it after an error. */
  values?: Record<string, string>;
}

const GENERIC_ERROR = 'Something went wrong. Please try again.';
const DUPLICATE_KEY = 11000;

const formValues = (formData: FormData) =>
  Object.fromEntries(
    [...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );

const summaryOf = (error: z.ZodError) =>
  `Check the highlighted fields: ${[...new Set(error.issues.map((issue) => issue.message))].join(' ')}`;

const fieldErrorsOf = (error: z.ZodError) =>
  Object.fromEntries(error.issues.map((issue) => [String(issue.path[0]), issue.message]));

const projectInput = z.object({
  name: z.string().trim().min(2, 'Enter a name of at least 2 characters.').max(80, 'Use at most 80 characters.'),
  projectCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(PROJECT_CODE_PATTERN, 'Use 2–10 capital letters or digits, starting with a letter.'),
  template: z.enum(PROJECT_TEMPLATES, { message: 'Choose a project type.' }),
  description: z.string().trim().max(2000, 'Use at most 2000 characters.'),
});

export async function createProject(_prev: CreateState | undefined, formData: FormData): Promise<CreateState> {
  const user = await requireUser();
  const values = formValues(formData);
  if (!canCreateProject(user)) {
    return { error: 'Only Managers can create projects.', values };
  }
  const parsed = projectInput.safeParse(values);
  if (!parsed.success) {
    return { error: summaryOf(parsed.error), fieldErrors: fieldErrorsOf(parsed.error), values };
  }

  const input = parsed.data;
  try {
    const db = await getDb();
    const projects = db.collection<Omit<ProjectDoc, '_id'>>(COLLECTIONS.projects);
    // projectCode is unique across old and new projects (unique index), so check both.
    if (await projects.findOne({ projectCode: input.projectCode }, { projection: { _id: 1 } })) {
      return { fieldErrors: { projectCode: 'That key is already used by another project.' }, values };
    }

    const creatorId = user.id;
    const now = new Date();
    await inTransaction(async (session, tx) => {
      const counter = await tx
        .collection<{ _id: string; seq: number }>('counters')
        .findOneAndUpdate(
          { _id: PROJECT_NUMBER_COUNTER_ID },
          { $inc: { seq: 1 } },
          { upsert: true, returnDocument: 'after', session },
        );
      const projectNumber = counter?.seq ?? 1;
      const inserted = await tx.collection<Omit<ProjectDoc, '_id'>>(COLLECTIONS.projects).insertOne(
        {
          projectCode: input.projectCode,
          projectNumber,
          name: input.name,
          description: input.description,
          template: input.template,
          statuses: DEFAULT_STATUSES[input.template],
          memberIds: [creatorId],
          teamIds: [],
          // A Manager picks the Scrum Masters afterwards, in the project's settings (Q11).
          scrumMasterIds: [],
          taskCounter: 0,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        },
        { session },
      );
      await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
        {
          actorId: creatorId,
          action: 'project.created',
          entityType: 'project',
          entityId: inserted.insertedId,
          projectId: inserted.insertedId,
          before: null,
          after: { projectCode: input.projectCode, name: input.name },
          at: now,
        },
        { session },
      );
    });
  } catch (cause) {
    if (cause instanceof MongoServerError && cause.code === DUPLICATE_KEY) {
      return { fieldErrors: { projectCode: 'That key is already used by another project.' }, values };
    }
    console.error('createProject failed', cause);
    return { error: GENERIC_ERROR, values };
  }

  redirect(`/projects/${input.projectCode}`);
}

/** Missing (field not shown, e.g. for an epic) counts as empty. */
const emptyIfMissing = (value: unknown) => value ?? '';

const optionalObjectId = z.preprocess(
  emptyIfMissing,
  z
    .string()
    .trim()
    .refine((value) => value === '' || ObjectId.isValid(value), 'Choose from the list.')
    .transform((value) => (value ? new ObjectId(value) : null)),
);

const workItemInput = z.object({
  projectCode: z.string().trim().min(1, 'Choose a project.'),
  type: z.enum(CREATABLE_TYPES, { message: 'Choose a type.' }),
  title: z.string().trim().min(3, 'Enter a summary of at least 3 characters.').max(200, 'Use at most 200 characters.'),
  description: z.string().trim().max(10000, 'Use at most 10000 characters.'),
  priority: z.enum(TASK_PRIORITIES, { message: 'Choose a priority.' }),
  assigneeId: z.preprocess(
    emptyIfMissing,
    z
      .string()
      .trim()
      .refine((value) => value === '' || PERSON_ID_PATTERN.test(value), 'Choose a person from the list.')
      .transform((value) => value || null),
  ),
  epicId: optionalObjectId,
  storyPoints: z.preprocess(
    emptyIfMissing,
    z
      .string()
      .trim()
      .refine(
        (value) => value === '' || /^\d{1,3}$/.test(value),
        'Enter a whole number from 0 to 999, or leave it empty.',
      )
      .transform((value) => (value === '' ? null : Number(value))),
  ),
  dueDate: z.preprocess(emptyIfMissing, dueDateValue),
  /** Release number in the chosen project (from the release page's Create menu); empty for none. */
  releaseNumber: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || /^\d{1,4}$/.test(value), 'That release is not valid.')
    .transform((value) => (value ? Number(value) : null)),
});

export async function createWorkItem(_prev: CreateState | undefined, formData: FormData): Promise<CreateState> {
  const user = await requireUser();
  const values = formValues(formData);
  if (!canCreateWorkItem()) {
    return { error: 'Only Managers and Scrum Masters can create work items.', values };
  }
  const parsed = workItemInput.safeParse(values);
  if (!parsed.success) {
    return { error: summaryOf(parsed.error), fieldErrors: fieldErrorsOf(parsed.error), values };
  }

  const input = parsed.data;
  const isEpic = input.type === 'epic';
  let taskCode: string;
  try {
    const db = await getDb();
    const projects = db.collection<ProjectDoc>(COLLECTIONS.projects);
    const tasks = db.collection<Omit<TaskDoc, '_id'>>(COLLECTIONS.tasks);
    const project = await projects.findOne({
      projectCode: input.projectCode,
      template: { $exists: true },
      status: { $ne: 'archived' },
    });
    if (!project) {
      return { fieldErrors: { projectCode: 'That project no longer exists.' }, values };
    }

    if (input.assigneeId) {
      if (!(await isActiveAppUser(input.assigneeId))) {
        return { fieldErrors: { assigneeId: 'That person is not an active user.' }, values };
      }
    }
    const epicId = isEpic ? null : input.epicId;
    if (epicId) {
      const epic = await tasks.findOne(
        { _id: epicId, projectId: project._id, type: 'epic' },
        { projection: { _id: 1 } },
      );
      if (!epic) {
        return { fieldErrors: { epicId: 'Choose an epic from the same project.' }, values };
      }
    }

    const release = input.releaseNumber
      ? await db
          .collection<ReleaseDoc>(COLLECTIONS.releases)
          .findOne({ projectId: project._id, number: input.releaseNumber }, { projection: { _id: 1 } })
      : null;
    if (input.releaseNumber && !release) {
      return { error: 'That release no longer exists in this project.', values };
    }

    const firstStatus = [...project.statuses].sort((a, b) => a.order - b.order)[0];
    const creatorId = user.id;
    const now = new Date();
    // Counter, task and audit row in one transaction. The counter is atomic: two people creating at once never
    // get the same key.
    const created = await inTransaction(async (session, tx) => {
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
          type: input.type,
          parentId: null,
          epicId,
          title: input.title,
          description: input.description,
          statusId: firstStatus?.id ?? 'todo',
          assigneeId: input.assigneeId,
          reporterId: creatorId,
          // The reporter and assignee follow the item from the start.
          watcherIds: [...new Set([creatorId, input.assigneeId].filter((id): id is string => Boolean(id)))],
          priority: input.priority,
          dueDate: input.dueDate,
          // Work items belong to one release; an epic can span several (releaseIds).
          releaseId: isEpic ? null : (release?._id ?? null),
          sprintId: null,
          ...(isEpic ? { releaseIds: release ? [release._id] : [] } : {}),
          storyPoints: isEpic ? null : input.storyPoints,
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
          action: 'task.created',
          entityType: 'task',
          entityId: inserted.insertedId,
          projectId: project._id,
          before: null,
          after: { taskCode: code, type: input.type },
          at: now,
        },
        { session },
      );
      return { taskCode: code, insertedId: inserted.insertedId };
    });
    taskCode = created.taskCode;
    const inserted = { insertedId: created.insertedId };
    await notifyAssignment({
      actorId: creatorId,
      task: { _id: inserted.insertedId, taskCode, title: input.title, projectId: project._id },
      from: null,
      to: input.assigneeId ?? null,
    });
    announce({
      kind: 'created',
      actorId: creatorId,
      projectId: project._id,
      task: { taskCode, title: input.title, type: input.type },
      assigneeId: input.assigneeId ?? null,
    });
  } catch (cause) {
    console.error('createWorkItem failed', cause);
    return { error: GENERIC_ERROR, values };
  }

  redirect(`/tasks/${taskCode}`);
}
