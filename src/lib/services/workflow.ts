import 'server-only';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ProjectStatus } from '@/lib/db/types';
import { canRequireApproval } from '@/lib/tasks/approval';

/** A project's statuses in workflow order. */
export async function getProjectStatuses(projectId: ObjectId): Promise<ProjectStatus[]> {
  const project = await (
    await getDb()
  )
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ _id: projectId }, { projection: { statuses: 1 } });
  return [...(project?.statuses ?? [])].sort((a, b) => a.order - b.order);
}

/**
 * Marks exactly the given statuses as "requires approval" (§4.2); statuses that can't be (the first one, Done
 * ones: canRequireApproval) are left off. Tickets already in a newly marked status wait for approval from then on.
 * Records the change in the activity log. Returns the ids now marked.
 */
export async function setApprovalStatuses(input: {
  projectId: ObjectId;
  actorId: string;
  statusIds: string[];
}): Promise<string[]> {
  const db = await getDb();
  const projects = db.collection<ProjectDoc>(COLLECTIONS.projects);
  const project = await projects.findOne({ _id: input.projectId }, { projection: { statuses: 1, updatedAt: 1 } });
  if (!project) {
    return [];
  }
  const wanted = new Set(input.statusIds);
  const statuses = project.statuses.map((status) => ({
    ...status,
    requiresApproval: wanted.has(status.id) && canRequireApproval(project.statuses, status.id),
  }));
  const before = project.statuses.filter((status) => status.requiresApproval).map((status) => status.id);
  const after = statuses.filter((status) => status.requiresApproval).map((status) => status.id);
  if (before.length === after.length && before.every((id) => after.includes(id))) {
    return after;
  }
  const now = new Date();
  await inTransaction(async (session, tx) => {
    await tx
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .updateOne({ _id: input.projectId }, { $set: { statuses, updatedAt: now } }, { session });
    await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
      {
        actorId: input.actorId,
        action: 'project.workflow_changed',
        entityType: 'project',
        entityId: input.projectId,
        projectId: input.projectId,
        before: { approvalStatusIds: before },
        after: { approvalStatusIds: after },
        at: now,
      },
      { session },
    );
  });
  return after;
}
