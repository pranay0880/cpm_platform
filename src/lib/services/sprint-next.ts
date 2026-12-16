import 'server-only';
import { MongoServerError, type Db, type ObjectId } from 'mongodb';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ReleaseDoc, SprintDoc } from '@/lib/db/types';
import { nextSprintDates, nextSprintName } from '@/lib/sprints/next';

const DUPLICATE_KEY = 11000;
const MAX_ATTEMPTS = 3;

/** The number and name the next sprint in this sprint's release would get. */
export async function planNextSprint(
  db: Db,
  sprint: Pick<SprintDoc, 'releaseId' | 'name'>,
): Promise<{ number: number; name: string }> {
  const [release, latest] = await Promise.all([
    db.collection<ReleaseDoc>(COLLECTIONS.releases).findOne({ _id: sprint.releaseId }, { projection: { number: 1 } }),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ releaseId: sprint.releaseId }, { projection: { number: 1 } })
      .sort({ number: -1 })
      .limit(1)
      .next(),
  ]);
  const number = (latest?.number ?? 0) + 1;
  return { number, name: nextSprintName(sprint.name, release?.number ?? 1, number) };
}

/**
 * Creates the planned sprint that follows `sprint` in the same release (see lib/sprints/next.ts for
 * its name and dates) and logs it. The unique (releaseId, number) index settles a race: retried on a clash.
 */
export async function createNextSprint(
  db: Db,
  sprint: Pick<SprintDoc, '_id' | 'projectId' | 'releaseId' | 'name' | 'startDate' | 'endDate'>,
  actorId: string,
  today: Date,
): Promise<SprintDoc> {
  const { startDate, endDate } = nextSprintDates(sprint, today);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { number, name } = await planNextSprint(db, sprint);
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
    try {
      const inserted = await db.collection<Omit<SprintDoc, '_id'>>(COLLECTIONS.sprints).insertOne(doc);
      const created: SprintDoc = { ...doc, _id: inserted.insertedId as ObjectId };
      await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne({
        actorId,
        action: 'sprint.created',
        entityType: 'sprint',
        entityId: created._id,
        projectId: sprint.projectId,
        before: null,
        after: { number, name, after: sprint._id, automatic: true },
        at: now,
      });
      return created;
    } catch (cause) {
      if (!(cause instanceof MongoServerError && cause.code === DUPLICATE_KEY)) {
        throw cause;
      }
    }
  }
  throw new Error('Could not number the next sprint: someone else created sprints at the same moment.');
}
