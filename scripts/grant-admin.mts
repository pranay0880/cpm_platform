import dns from 'node:dns';
import { MongoClient, ObjectId } from 'mongodb';

/**
 * Makes someone a Cadence Admin, for the first Admin (or if every Admin has left). After that, Admins manage
 * access on the Access page. Writes the same records the page does: the person's `access` document and an
 * `accessHistory` row, both by "setup script".
 * Run: node --env-file=.env.local --experimental-strip-types scripts/grant-admin.mts <EmpId>
 */

const empId = process.argv[2]?.trim();
if (!empId) {
  throw new Error('Usage: scripts/grant-admin.mts <EmpId>');
}
const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error('MONGODB_URI is not set in .env.local');
}
if (process.env.MONGODB_DNS_SERVERS) {
  const servers = process.env.MONGODB_DNS_SERVERS.split(',')
    .map((server) => server.trim())
    .filter(Boolean);
  dns.setServers(servers);
  dns.promises.setServers(servers);
}

/** The level an AuthX code gives (as src/lib/authx/roles.ts), for the history row's "from". */
function authxLevel(access: unknown): string | null {
  const code = process.env.AUTHX_PROJECT_CODE?.trim() || 'AAP-SPM';
  const codes = Array.isArray(access) ? access.filter((entry): entry is string => typeof entry === 'string') : [];
  const order: [string, string][] = [
    ['ADMIN', 'admin'],
    ['MGR', 'manager'],
    ['SM', 'scrum_master'],
    ['LEAD', 'team_lead'],
    ['USER', 'employee'],
  ];
  return order.find(([suffix]) => codes.includes(`${code}-${suffix}`))?.[1] ?? null;
}

const client = await new MongoClient(uri).connect();
try {
  const db = client.db(process.env.MONGODB_DB ?? 'PMP');
  const user = await db
    .collection('users')
    .findOne({ EmpId: empId, Active: { $ne: false }, lastWorkingDate: { $in: ['', null] } });
  if (!user) {
    throw new Error(`${empId} is not an active user in ${db.databaseName}.users.`);
  }
  const before = await db.collection<{ _id: string; level: string }>('access').findOne({ _id: empId });
  if (before?.level === 'admin') {
    console.log(`${user.FullName ?? empId} is already an Admin.`);
  } else {
    const now = new Date();
    await db
      .collection<{ _id: string }>('access')
      .updateOne(
        { _id: empId },
        { $set: { level: 'admin', updatedAt: now, updatedBy: 'setup', updatedByName: 'setup script' } },
        { upsert: true },
      );
    await db.collection('accessHistory').insertOne({
      _id: new ObjectId(),
      empId,
      from: before ? (before.level === 'none' ? null : before.level) : authxLevel(user.Access),
      to: 'admin',
      by: 'setup',
      byName: 'setup script',
      at: now,
    });
    console.log(`${user.FullName ?? empId} (${empId}) is now a Cadence Admin.`);
  }
} finally {
  await client.close();
}
