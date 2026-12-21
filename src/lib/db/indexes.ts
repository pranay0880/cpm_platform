import type { CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import { COLLECTIONS } from './collections.ts';

interface IndexDefinition {
  collection: string;
  key: IndexSpecification;
  options?: CreateIndexesOptions;
}

/**
 * Every index the app relies on, in one place. Created when a server instance first connects
 * (src/lib/db/mongo.ts) and by `npm run db:indexes`. createIndex does nothing when an identical index
 * exists, so this is safe to run any number of times.
 *
 * Unique indexes keep keys and numbers from colliding when two people act at the same moment; the
 * others serve the app's common queries. Indexes on `notifications`, `poker_sessions` and `teams_channels`
 * are created by their own services.
 */
export const INDEXES: readonly IndexDefinition[] = [
  // Sessions: looked up by token hash; MongoDB deletes each one once it expires.
  { collection: COLLECTIONS.sessions, key: { tokenHash: 1 }, options: { unique: true } },
  { collection: COLLECTIONS.sessions, key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },

  // People (AuthX format) and their app settings.
  { collection: COLLECTIONS.users, key: { EmpId: 1 }, options: { unique: true } },
  { collection: COLLECTIONS.users, key: { Email: 1 } },
  { collection: COLLECTIONS.userSettings, key: { empId: 1 }, options: { unique: true } },

  // Projects: the URL key, and the number used in ticket keys (new-format projects only).
  { collection: COLLECTIONS.projects, key: { projectCode: 1 }, options: { unique: true } },
  {
    collection: COLLECTIONS.projects,
    key: { projectNumber: 1 },
    options: {
      name: 'projectNumber_1',
      unique: true,
      partialFilterExpression: { projectNumber: { $type: 'number' } },
    },
  },

  // Releases and sprints are numbered within their parent; the unique index settles a race.
  { collection: COLLECTIONS.releases, key: { projectId: 1, number: 1 }, options: { unique: true } },
  { collection: COLLECTIONS.sprints, key: { releaseId: 1, number: 1 }, options: { unique: true } },
  { collection: COLLECTIONS.sprints, key: { projectId: 1, state: 1 } },

  // Tasks: open by key; board, backlog and reports read by project and sprint; "Assigned to me".
  { collection: COLLECTIONS.tasks, key: { taskCode: 1 }, options: { unique: true } },
  {
    collection: COLLECTIONS.tasks,
    key: { projectId: 1, seq: 1 },
    options: { unique: true, partialFilterExpression: { seq: { $type: 'number' } } },
  },
  { collection: COLLECTIONS.tasks, key: { projectId: 1, type: 1 } },
  { collection: COLLECTIONS.tasks, key: { sprintId: 1 } },
  { collection: COLLECTIONS.tasks, key: { parentId: 1 } },
  { collection: COLLECTIONS.tasks, key: { epicId: 1 } },
  { collection: COLLECTIONS.tasks, key: { assigneeId: 1, updatedAt: -1 } },
  // Calendar: tickets due in a date range, by project.
  { collection: COLLECTIONS.tasks, key: { projectId: 1, dueDate: 1 } },
  // Leave overlapping a date range, per person.
  { collection: COLLECTIONS.leaves, key: { personId: 1, startDate: 1 } },
  { collection: COLLECTIONS.leaves, key: { startDate: 1, endDate: 1 } },

  // Comments on a ticket, newest first.
  { collection: COLLECTIONS.comments, key: { taskId: 1, createdAt: -1 } },

  // Activity: ticket History, reports (project timeline) and profiles (a person's actions).
  { collection: COLLECTIONS.activity, key: { entityType: 1, entityId: 1, at: 1 } },
  { collection: COLLECTIONS.activity, key: { projectId: 1, action: 1, at: 1 } },
  { collection: COLLECTIONS.activity, key: { actorId: 1, at: -1 } },

  // Access history, newest first, overall and per person.
  { collection: COLLECTIONS.accessHistory, key: { at: -1 } },
  { collection: COLLECTIONS.accessHistory, key: { empId: 1, at: -1 } },

  // Credits: one award per event; leaderboards by period and project; a person's history; reopen take-back.
  { collection: COLLECTIONS.credits, key: { sourceKey: 1 }, options: { unique: true } },
  { collection: COLLECTIONS.credits, key: { at: -1, projectId: 1 } },
  { collection: COLLECTIONS.credits, key: { personId: 1, at: -1 } },
  { collection: COLLECTIONS.credits, key: { taskId: 1 } },
];

/** Creates every index in INDEXES. Returns the ones that failed (e.g. duplicates in existing data). */
export async function ensureIndexes(db: Db): Promise<{ index: string; error: string }[]> {
  const failures: { index: string; error: string }[] = [];
  for (const { collection, key, options } of INDEXES) {
    try {
      await db.collection(collection).createIndex(key, options ?? {});
    } catch (cause) {
      failures.push({
        index: `${collection} ${JSON.stringify(key)}`,
        error: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }
  return failures;
}
