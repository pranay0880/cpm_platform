import 'server-only';
import { io } from 'next/cache';
import { MongoClient, type Db } from 'mongodb';
import { applyDnsOverride } from '@/lib/db/dns-override';
import { ensureIndexes } from '@/lib/db/indexes';

const DEFAULT_DB_NAME = 'PMP';

// Reuse one client across hot reloads in dev and across requests in prod.
const globalForMongo = globalThis as unknown as {
  mongoClientPromise?: Promise<MongoClient>;
};

function connect(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set. Copy .env.example to .env.local and fill it in.');
  }
  applyDnsOverride();
  return new MongoClient(uri).connect().then((client) => {
    // Once per server instance: make sure the app's indexes exist (a no-op when they do). Runs in the
    // background; a failure is logged and never blocks a request.
    ensureIndexes(client.db(process.env.MONGODB_DB ?? DEFAULT_DB_NAME))
      .then((failures) => {
        for (const failure of failures) {
          console.error(`Index not created: ${failure.index}: ${failure.error}`);
        }
      })
      .catch((cause: unknown) => console.error('Index check failed', cause));
    return client;
  });
}

/** The shared client and the app database. Most code wants getDb(); transactions need the client. */
export async function getMongo(): Promise<{ client: MongoClient; db: Db }> {
  // The MongoDB driver reads the clock (new Date()) internally. io() tells Next.js that IO follows, so with
  // cacheComponents a prerender suspends here instead of failing with "unstable value new Date()".
  // During a request (and in server actions) it resolves immediately.
  await io();
  if (!globalForMongo.mongoClientPromise) {
    globalForMongo.mongoClientPromise = connect().catch((error: unknown) => {
      // Don't cache a failed connection; the next request retries.
      globalForMongo.mongoClientPromise = undefined;
      throw error;
    });
  }
  const client = await globalForMongo.mongoClientPromise;
  return { client, db: client.db(process.env.MONGODB_DB ?? DEFAULT_DB_NAME) };
}

export async function getDb(): Promise<Db> {
  return (await getMongo()).db;
}
