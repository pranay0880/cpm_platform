/**
 * Creates every index the app relies on (src/lib/db/indexes.ts). Safe to run any number of times.
 * The app also does this when a server instance first connects; run it by hand after restoring or
 * copying a database, or to see any index that can't be created.
 * Run: npm run db:indexes
 */
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import { ensureIndexes, INDEXES } from '../src/lib/db/indexes.ts';

const dnsServers = process.env.MONGODB_DNS_SERVERS;
if (dnsServers) {
  const servers = dnsServers
    .split(',')
    .map((server) => server.trim())
    .filter(Boolean);
  dns.setServers(servers);
  dns.promises.setServers(servers);
}
const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error('MONGODB_URI is not set in .env.local');
}
const client = await new MongoClient(uri).connect();
try {
  const failures = await ensureIndexes(client.db(process.env.MONGODB_DB ?? 'PMP'));
  console.log(`Checked ${INDEXES.length} indexes; ${failures.length} failed.`);
  for (const failure of failures) {
    console.error(`  ${failure.index}: ${failure.error}`);
  }
  process.exitCode = failures.length > 0 ? 1 : 0;
} finally {
  await client.close();
}
