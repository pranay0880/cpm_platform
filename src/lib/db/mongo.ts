import 'server-only';
import { io } from 'next/cache';
import { MongoClient, type Db } from 'mongodb';
import { applyDnsOverride } from '@/lib/db/dns-override';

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
  return new MongoClient(uri).connect();
}

export async function getDb(): Promise<Db> {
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
  return client.db(process.env.MONGODB_DB ?? DEFAULT_DB_NAME);
}
