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
import type { ActivityDoc, ProjectDoc, ReleaseDoc } from '@/lib/db/types';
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

const releaseInput = z
  .object({
    name: z.string().trim().min(2, 'Enter a name of at least 2 characters.').max(80, 'Use at most 80 characters.'),
    description: z.string().trim().max(2000, 'Use at most 2000 characters.'),
    startDate: optionalDate,
    targetDate: optionalDate,
  })
  .refine((input) => !input.startDate || !input.targetDate || input.targetDate >= input.startDate, {
    path: ['targetDate'],
    message: 'The release date can’t be before the start date.',
  });

/** Bound to the project key in the page: createRelease.bind(null, projectCode). */
export async function createRelease(
  projectCode: string,
  _prev: CreateState | undefined,
  formData: FormData,
): Promise<CreateState> {
  const user = await requireUser();
  const values = Object.fromEntries(
    [...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  if (!canManageReleases(user, await getProjectRoles(projectCode))) {
    return { error: 'Only a Manager or this project’s Scrum Master can create releases.', values };
  }
  const parsed = releaseInput.safeParse(values);
  if (!parsed.success) {
    return {
      error: 'Check the highlighted fields.',
      fieldErrors: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])),
      values,
    };
  }

  const input = parsed.data;
  let releaseNumber = 0;
  try {
    const db = await getDb();
    const project = await db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .findOne({ projectCode, template: { $exists: true } }, { projection: { _id: 1 } });
    if (!project) {
      return { error: 'This project no longer exists.', values };
    }
    const releases = db.collection<Omit<ReleaseDoc, '_id'>>(COLLECTIONS.releases);
    await releases.createIndex({ projectId: 1, number: 1 }, { unique: true });

    // Next number = highest + 1; the unique index settles a race, so retry on a clash.
    let insertedId: ObjectId | null = null;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && !insertedId; attempt += 1) {
      const latest = await releases.find({ projectId: project._id }).sort({ number: -1 }).limit(1).next();
      releaseNumber = (latest?.number ?? 0) + 1;
      const now = new Date();
      const number = releaseNumber;
      try {
        // The release and its audit row are saved together.
        insertedId = await inTransaction(async (session, tx) => {
          const inserted = await tx.collection<Omit<ReleaseDoc, '_id'>>(COLLECTIONS.releases).insertOne(
            {
              projectId: project._id,
              number,
              name: input.name,
              description: input.description,
              startDate: input.startDate,
              targetDate: input.targetDate,
              state: 'planned',
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
          await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
            {
              actorId: user.id,
              action: 'release.created',
              entityType: 'release',
              entityId: inserted.insertedId,
              projectId: project._id,
              before: null,
              after: { number, name: input.name },
              at: now,
            },
            { session },
          );
          return inserted.insertedId;
        });
      } catch (cause) {
        if (!(cause instanceof MongoServerError && cause.code === DUPLICATE_KEY)) {
          throw cause;
        }
      }
    }
    if (!insertedId) {
      return { error: 'Someone else created a release at the same moment. Please try again.', values };
    }
  } catch (cause) {
    console.error('createRelease failed', cause);
    return { error: 'Something went wrong. Please try again.', values };
  }

  redirect(`/projects/${projectCode}/releases/${releaseNumber}`);
}
