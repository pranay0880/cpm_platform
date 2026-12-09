/**
 * Demo planning data for project CPM: Release 1 (active) with Sprint 1 (active).
 * Links the demo epic to Release 1 and puts the epic's work items (and their sub-tasks)
 * into Sprint 1.
 * Run: npm run seed:release   (after npm run seed:stories)
 * Idempotent: release/sprint are matched by number; only empty links are filled in.
 */
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import { COLLECTIONS } from '../src/lib/db/collections.ts';

const PROJECT_CODE = 'CPM';
const DAY_MS = 24 * 60 * 60 * 1000;
const SPRINT_DAYS = 14;

async function main(): Promise<void> {
  const dnsServers = process.env.MONGODB_DNS_SERVERS;
  if (dnsServers) {
    const servers = dnsServers.split(',').map((server) => server.trim()).filter(Boolean);
    dns.setServers(servers);
    dns.promises.setServers(servers);
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not set in .env.local');
  }

  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(process.env.MONGODB_DB ?? 'PMP');
    const project = await db.collection(COLLECTIONS.projects).findOne({ projectCode: PROJECT_CODE });
    if (!project) {
      throw new Error('Project CPM not found. Run `npm run seed:stories` first.');
    }
    const releases = db.collection(COLLECTIONS.releases);
    const sprints = db.collection(COLLECTIONS.sprints);
    const tasks = db.collection(COLLECTIONS.tasks);
    await releases.createIndex({ projectId: 1, number: 1 }, { unique: true });
    await sprints.createIndex({ releaseId: 1, number: 1 }, { unique: true });
    await sprints.createIndex({ state: 1 });
    await tasks.createIndex({ sprintId: 1 });

    const now = new Date();
    await releases.updateOne(
      { projectId: project._id, number: 1 },
      {
        $setOnInsert: {
          projectId: project._id,
          number: 1,
          name: 'Release 1',
          description: 'Dev complete 12/22, QA complete by 12/31, Target Prod Deploy 01/05',
          startDate: now,
          targetDate: new Date(now.getTime() + 2 * SPRINT_DAYS * DAY_MS),
          state: 'active',
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    const release = await releases.findOne({ projectId: project._id, number: 1 });
    if (!release) {
      throw new Error('Release upsert failed.');
    }

    await sprints.updateOne(
      { releaseId: release._id, number: 1 },
      {
        $setOnInsert: {
          projectId: project._id,
          releaseId: release._id,
          number: 1,
          name: 'R1 Sprint 1',
          goal: 'Projects list and board basics',
          startDate: now,
          endDate: new Date(now.getTime() + SPRINT_DAYS * DAY_MS),
          state: 'active',
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    const sprint = await sprints.findOne({ releaseId: release._id, number: 1 });
    if (!sprint) {
      throw new Error('Sprint upsert failed.');
    }
    console.log(`release  R1 "${release.name}"; sprint "${sprint.name}" (active)`);

    const epic = await tasks.findOne({ projectId: project._id, type: 'epic', title: 'Project browsing and boards' });
    if (!epic) {
      throw new Error('Demo epic not found. Run `npm run seed:stories` first.');
    }
    if (!(epic.releaseIds ?? []).some((id: { equals: (other: unknown) => boolean }) => id.equals(release._id))) {
      await tasks.updateOne({ _id: epic._id }, { $addToSet: { releaseIds: release._id } });
      console.log(`linked   ${epic.taskCode} → R1`);
    }

    const items = await tasks.find({ epicId: epic._id }).toArray();
    const ids = [...items.map((item) => item._id)];
    const subtasks = await tasks.find({ parentId: { $in: ids } }).toArray();
    for (const item of [...items, ...subtasks]) {
      if (!item.sprintId) {
        await tasks.updateOne(
          { _id: item._id },
          { $set: { sprintId: sprint._id, releaseId: release._id, updatedAt: new Date() } },
        );
        console.log(`planned  ${item.taskCode} → ${sprint.name}`);
      }
    }
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
