/**
 * Migration to the "P1-0001" key format (src/lib/tasks/task-key.ts).
 * Run: npm run migrate:task-keys
 *
 * - Gives every new-format project a numeric project number (1, 2, …); converts the
 *   earlier "01" string form to a number.
 * - Gives every new-format task a `seq` if it has none, and rewrites its key from
 *   project number + seq.
 * Idempotent. Ignores the earlier build's documents in the same collections
 * (they have no `template` / `type` field).
 */
import dns from 'node:dns';
import { MongoClient } from 'mongodb';
import { COLLECTIONS } from '../src/lib/db/collections.ts';
import { buildTaskKey } from '../src/lib/tasks/task-key.ts';

// Shared with scripts/seed-demo-stories.mts.
const PROJECT_NUMBER_COUNTER = 'cpmProjectNumber';
const PROJECT_NUMBER_INDEX = 'projectNumber_1';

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
    const projects = db.collection(COLLECTIONS.projects);
    const tasks = db.collection(COLLECTIONS.tasks);
    const counters = db.collection<{ _id: string; seq: number }>('counters');

    // The previous version of this index only covered string numbers.
    const existing = (await projects.indexes()).find((index) => index.name === PROJECT_NUMBER_INDEX);
    if (existing && JSON.stringify(existing.partialFilterExpression).includes('string')) {
      await projects.dropIndex(PROJECT_NUMBER_INDEX);
    }
    await projects.createIndex(
      { projectNumber: 1 },
      { name: PROJECT_NUMBER_INDEX, unique: true, partialFilterExpression: { projectNumber: { $type: 'number' } } },
    );
    await tasks.createIndex(
      { projectId: 1, seq: 1 },
      { unique: true, partialFilterExpression: { seq: { $type: 'number' } } },
    );

    const newFormatProjects = await projects.find({ template: { $exists: true } }).sort({ createdAt: 1 }).toArray();
    for (const project of newFormatProjects) {
      let projectNumber = Number(project.projectNumber);
      if (!Number.isInteger(projectNumber) || projectNumber < 1) {
        const counter = await counters.findOneAndUpdate(
          { _id: PROJECT_NUMBER_COUNTER },
          { $inc: { seq: 1 } },
          { upsert: true, returnDocument: 'after' },
        );
        projectNumber = counter?.seq ?? 1;
      }
      if (project.projectNumber !== projectNumber) {
        await projects.updateOne({ _id: project._id }, { $set: { projectNumber, updatedAt: new Date() } });
        console.log(`project  ${project.projectCode} → number ${projectNumber}`);
      }

      const projectTasks = await tasks
        .find({ projectId: project._id, type: { $exists: true } })
        .sort({ createdAt: 1 })
        .toArray();
      for (const task of projectTasks) {
        let seq = Number(task.seq);
        if (!Number.isInteger(seq)) {
          const counted = await projects.findOneAndUpdate(
            { _id: project._id },
            { $inc: { taskCounter: 1 } },
            { returnDocument: 'after' },
          );
          seq = Number(counted?.taskCounter);
        }
        const taskCode = buildTaskKey(projectNumber, seq);
        if (task.taskCode !== taskCode || task.seq !== seq) {
          await tasks.updateOne({ _id: task._id }, { $set: { seq, taskCode } });
          console.log(`task     ${task.taskCode} → ${taskCode}`);
        }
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
