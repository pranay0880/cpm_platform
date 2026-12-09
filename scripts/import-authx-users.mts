/**
 * Replaces PMP's `users` collection with an AuthX users export (mongoexport / Compass JSON array).
 * Run: node --env-file=.env.local scripts/import-authx-users.mts <path-to-AuthX_Prod.users.json>
 *
 * Deletes every existing document in PMP.users first, then inserts the export as-is (AuthX field
 * names and _id values kept). Adds a unique index on EmpId, which the app uses to find people.
 */
import dns from 'node:dns';
import { readFileSync } from 'node:fs';
import { BSON, MongoClient, type Document } from 'mongodb';

const file = process.argv[2];
if (!file) {
  throw new Error('Usage: scripts/import-authx-users.mts <path-to-users.json>');
}
const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error('MONGODB_URI is not set in .env.local');
}
if (process.env.MONGODB_DNS_SERVERS) {
  const servers = process.env.MONGODB_DNS_SERVERS.split(',').map((server) => server.trim()).filter(Boolean);
  dns.setServers(servers);
  dns.promises.setServers(servers);
}

const users = BSON.EJSON.parse(readFileSync(file, 'utf8')) as Document[];
if (!Array.isArray(users) || users.length === 0 || users.some((user) => typeof user.EmpId !== 'string')) {
  throw new Error('Expected a JSON array of AuthX users, each with an EmpId.');
}

const client = await new MongoClient(uri).connect();
try {
  const collection = client.db(process.env.MONGODB_DB ?? 'PMP').collection('users');
  const removed = await collection.deleteMany({});
  // Old app-user indexes (e.g. unique email) don't fit AuthX documents.
  await collection.dropIndexes().catch(() => undefined);
  const inserted = await collection.insertMany(users);
  await collection.createIndex({ EmpId: 1 }, { unique: true });
  console.log(`Removed ${removed.deletedCount} old user(s); imported ${inserted.insertedCount} AuthX user(s).`);
} finally {
  await client.close();
}
