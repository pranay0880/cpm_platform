import 'server-only';
import { MongoServerError, type ClientSession, type Db, type ObjectId } from 'mongodb';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ReleaseDoc, SprintDoc } from '@/lib/db/types';
import { nextSprintDates, nextSprintName } from '@/lib/sprints/next';

const DUPLICATE_KEY = 11000;
const MAX_ATTEMPTS = 3;

/** True for MongoDB's duplicate-key error (a unique index refused the write). */
export function isDuplicateKey(cause: unknown): boolean {
  return cause instanceof MongoServerError && cause.code === DUPLICATE_KEY;
}

/**
 * Runs `work` again (up to 3 times in all) when a unique index refuses it, e.g. two people numbering a
 * sprint at the same moment. Use around a whole transaction: a duplicate key aborts the transaction.
 */
export async function retryOnDuplicateKey<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (cause) {
      if (!isDuplicateKey(cause) || attempt >= MAX_ATTEMPTS) {
        throw cause;
      }
    }
  }
}

/** The number and name the next sprint in this sprint's release would get. */
export async function planNextSprint(
  db: Db,
  sprint: Pick<SprintDoc, 'releaseId' | 'name'>,
  session?: ClientSession,
): Promise<{ number: number; name: string }> {
  const [release, latest] = await Promise.all([
    db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .findOne({ _id: sprint.releaseId }, { projection: { number: 1 }, session }),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ releaseId: sprint.releaseId }, { projection: { number: 1 }, session })
      .sort({ number: -1 })
      .limit(1)
      .next(),
  ]);
  const number = (latest?.number ?? 0) + 1;
  return { number, name: nextSprintName(sprint.name, release?.number ?? 1, number) };
}

/**
 * Creates the planned sprint that follows `sprint` in the same release (see lib/sprints/next.ts for
 * its name and dates) and logs it. The unique (releaseId, number) index settles a race.
 *
 * With a `session` (inside a transaction) it makes one attempt and a clash throws, so the caller retries the
 * whole transaction (retryOnDuplicateKey). Without one it retries by itself.
 */
export async function createNextSprint(
  db: Db,
  sprint: Pick<SprintDoc, '_id' | 'projectId' | 'releaseId' | 'name' | 'startDate' | 'endDate'>,
  actorId: string,
  today: Date,
  session?: ClientSession,
): Promise<SprintDoc> {
  const { startDate, endDate } = nextSprintDates(sprint, today);
  const attempt = async (): Promise<SprintDoc> => {
    const { number, name } = await planNextSprint(db, sprint, session);
    const now = new Date();
    const doc: Omit<SprintDoc, '_id'> = {
      projectId: sprint.projectId,
      releaseId: sprint.releaseId,
      number,
      name,
      goal: '',
      startDate,
      endDate,
      state: 'planned',
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.collection<Omit<SprintDoc, '_id'>>(COLLECTIONS.sprints).insertOne(doc, { session });
    const created: SprintDoc = { ...doc, _id: inserted.insertedId as ObjectId };
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
      {
        actorId,
        action: 'sprint.created',
        entityType: 'sprint',
        entityId: created._id,
        projectId: sprint.projectId,
        before: null,
        after: { number, name, after: sprint._id, automatic: true },
        at: now,
      },
      { session },
    );
    return created;
  };
  return session ? attempt() : retryOnDuplicateKey(attempt);
}
