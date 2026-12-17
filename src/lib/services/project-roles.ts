import 'server-only';
import { cache } from 'react';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc } from '@/lib/db/types';
import { listActivePeople, type Person } from '@/lib/authx/directory';

/** What the per-project permission checks need (permissions.ts → runsProject). */
export interface ProjectRolesRef {
  _id: ObjectId;
  projectCode: string;
  name: string;
  scrumMasterIds: string[];
}

/**
 * A project's id, name and Scrum Masters by its code, or null. Memoized per request, so a page and its
 * components share one lookup. Server actions call it too (there it simply isn't memoized).
 */
export const getProjectRoles = cache(async (projectCode: string): Promise<ProjectRolesRef | null> => {
  const project = await (
    await getDb()
  )
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne(
      { projectCode, template: { $exists: true } },
      { projection: { _id: 1, projectCode: 1, name: 1, scrumMasterIds: 1 } },
    );
  return project ? { ...project, scrumMasterIds: project.scrumMasterIds ?? [] } : null;
});

/** People who can be picked as a project's Scrum Master: active users with the Scrum Master role (AAP-SPM-SM). */
export async function listScrumMasterCandidates(): Promise<Person[]> {
  return (await listActivePeople())
    .filter((person) => person.role === 'scrum_master')
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Replaces a project's Scrum Masters. Keeps only ids of current Scrum Masters, so a stale or forged id is
 * dropped. Records the change in the activity log. Returns the saved list.
 */
export async function setProjectScrumMasters(input: {
  project: ProjectRolesRef;
  actorId: string;
  scrumMasterIds: string[];
}): Promise<string[]> {
  const allowed = new Set((await listScrumMasterCandidates()).map((person) => person.id));
  const next = [...new Set(input.scrumMasterIds)].filter((id) => allowed.has(id));
  const before = input.project.scrumMasterIds;
  if (before.length === next.length && before.every((id) => next.includes(id))) {
    return next;
  }
  const now = new Date();
  await inTransaction(async (session, db) => {
    await db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .updateOne({ _id: input.project._id }, { $set: { scrumMasterIds: next, updatedAt: now } }, { session });
    await db.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
      {
        actorId: input.actorId,
        action: 'project.scrum_masters_changed',
        entityType: 'project',
        entityId: input.project._id,
        projectId: input.project._id,
        before: { scrumMasterIds: before },
        after: { scrumMasterIds: next },
        at: now,
      },
      { session },
    );
  });
  return next;
}
