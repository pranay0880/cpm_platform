'use server';

import { redirect } from 'next/navigation';
import { MongoServerError, ObjectId } from 'mongodb';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectRoles } from '@/lib/services/project-roles';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ReleaseDoc, SprintDoc } from '@/lib/db/types';
import type { CreateState } from '@/app/(app)/create/actions';

const DUPLICATE_KEY = 11000;
const MAX_ATTEMPTS = 3;

/** yyyy-mm-dd from <input type="date">, or empty. Stored as UTC midnight of that day. */
const optionalDate = z
  .string()
  .trim()
  .refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Enter a valid date.')
  .transform((value) => (value ? new Date(`${value}T00:00:00Z`) : null))
  .refine((value) => value === null || !Number.isNaN(value.getTime()), 'Enter a valid date.');

const sprintInput = z
  .object({
    releaseNumber: z
      .string()
      .trim()
      .regex(/^\d{1,4}$/, 'Choose a release.')
      .transform(Number),
    name: z.string().trim().max(80, 'Use at most 80 characters.'),
    goal: z.string().trim().max(1000, 'Use at most 1000 characters.'),
    startDate: optionalDate,
    endDate: optionalDate,
  })
  .refine((input) => !input.startDate || !input.endDate || input.endDate >= input.startDate, {
    path: ['endDate'],
    message: 'The end date can’t be before the start date.',
  });

/** Bound to the project key in the page: createSprint.bind(null, projectCode). */
export async function createSprint(
  projectCode: string,
  _prev: CreateState | undefined,
  formData: FormData,
): Promise<CreateState> {
  const user = await requireUser();
  const values = Object.fromEntries(
    [...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  if (!canManageReleases(user, await getProjectRoles(projectCode))) {
    return { error: 'Only a Manager or this project’s Scrum Master can create sprints.', values };
  }
  const parsed = sprintInput.safeParse(values);
  if (!parsed.success) {
    return {
      error: 'Check the highlighted fields.',
      fieldErrors: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])),
      values,
    };
  }

  const input = parsed.data;
  try {
    const db = await getDb();
    const project = await db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .findOne({ projectCode, template: { $exists: true } }, { projection: { _id: 1 } });
    if (!project) {
      return { error: 'This project no longer exists.', values };
    }
    const release = await db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .findOne({ projectId: project._id, number: input.releaseNumber }, { projection: { _id: 1 } });
    if (!release) {
      return { error: 'Check the highlighted fields.', fieldErrors: { releaseNumber: 'Choose a release.' }, values };
    }
    const sprints = db.collection<Omit<SprintDoc, '_id'>>(COLLECTIONS.sprints);
    await sprints.createIndex({ releaseId: 1, number: 1 }, { unique: true });

    // Next number in the release = highest + 1; the unique index settles a race, so retry on a clash.
    let created: { id: ObjectId; number: number; name: string } | null = null;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && !created; attempt += 1) {
      const latest = await sprints.find({ releaseId: release._id }).sort({ number: -1 }).limit(1).next();
      const number = (latest?.number ?? 0) + 1;
      const name = input.name || `R${input.releaseNumber} Sprint ${number}`;
      const now = new Date();
      try {
        // The sprint and its audit row are saved together.
        const id = await inTransaction(async (session, tx) => {
          const inserted = await tx.collection<Omit<SprintDoc, '_id'>>(COLLECTIONS.sprints).insertOne(
            {
              projectId: project._id,
              releaseId: release._id,
              number,
              name,
              goal: input.goal,
              startDate: input.startDate,
              endDate: input.endDate,
              state: 'planned',
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
          await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
            {
              actorId: user.id,
              action: 'sprint.created',
              entityType: 'sprint',
              entityId: inserted.insertedId,
              projectId: project._id,
              before: null,
              after: { releaseNumber: input.releaseNumber, number, name },
              at: now,
            },
            { session },
          );
          return inserted.insertedId;
        });
        created = { id, number, name };
      } catch (cause) {
        if (!(cause instanceof MongoServerError && cause.code === DUPLICATE_KEY)) {
          throw cause;
        }
      }
    }
    if (!created) {
      return { error: 'Someone else created a sprint at the same moment. Please try again.', values };
    }
  } catch (cause) {
    console.error('createSprint failed', cause);
    return { error: 'Something went wrong. Please try again.', values };
  }

  redirect(`/projects/${projectCode}/backlog`);
}
