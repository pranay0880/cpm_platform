import 'server-only';
import type { ClientSession, Db } from 'mongodb';
import { getMongo } from '@/lib/db/mongo';

/**
 * Runs `work` in one MongoDB transaction: either every write inside it is saved, or none is. Used so a
 * change and its audit row (`activity`) can't be saved apart. Pass `{ session }` to every read and write
 * inside `work`.
 *
 * The driver may run `work` more than once on a transient error, so keep side effects that leave the
 * database (notifications, Teams posts, emails) after this call, never inside it. Index creation isn't
 * allowed inside a transaction either.
 */
export async function inTransaction<T>(work: (session: ClientSession, db: Db) => Promise<T>): Promise<T> {
  const { client, db } = await getMongo();
  const session = client.startSession();
  try {
    return await session.withTransaction(() => work(session, db));
  } finally {
    await session.endSession();
  }
}
