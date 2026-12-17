import 'server-only';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ReleaseDoc } from '@/lib/db/types';
import { awardProjectCompleted, safelyAward } from '@/lib/services/credits';
import type { CreditRuleId } from '@/lib/credits/rules';

/** A project's deadline, completion and milestones (releases), as the settings page shows them. */
export interface ProjectDelivery {
  deadline: Date | null;
  status: ProjectDoc['status'];
  completedAt: Date | null;
  releases: {
    number: number;
    name: string;
    state: ReleaseDoc['state'];
    targetDate: Date | null;
    releasedAt: Date | null;
  }[];
}

export async function getProjectDelivery(projectId: ObjectId): Promise<ProjectDelivery | null> {
  const db = await getDb();
  const [project, releases] = await Promise.all([
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .findOne({ _id: projectId }, { projection: { deadline: 1, status: 1, completedAt: 1 } }),
    db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .find({ projectId }, { projection: { number: 1, name: 1, state: 1, targetDate: 1, releasedAt: 1 } })
      .sort({ number: 1 })
      .toArray(),
  ]);
  if (!project) {
    return null;
  }
  return {
    deadline: project.deadline ?? null,
    status: project.status,
    completedAt: project.completedAt ?? null,
    releases: releases.map((release) => ({
      number: release.number,
      name: release.name,
      state: release.state,
      targetDate: release.targetDate,
      releasedAt: release.releasedAt ?? null,
    })),
  };
}

/** Sets or clears the deadline (midnight UTC of the day) and logs the change. Refused once the project is closed. */
export async function setProjectDeadline(input: {
  projectId: ObjectId;
  actorId: string;
  deadline: Date | null;
}): Promise<string | null> {
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ _id: input.projectId }, { projection: { deadline: 1, status: 1 } });
  if (!project) {
    return 'This project no longer exists.';
  }
  if (project.status === 'closed') {
    return 'This project is completed; its deadline can’t change.';
  }
  const before = project.deadline ?? null;
  if ((before?.getTime() ?? null) === (input.deadline?.getTime() ?? null)) {
    return null;
  }
  const now = new Date();
  await inTransaction(async (session, tx) => {
    await tx
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .updateOne({ _id: input.projectId }, { $set: { deadline: input.deadline, updatedAt: now } }, { session });
    await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
      {
        actorId: input.actorId,
        action: 'project.deadline_changed',
        entityType: 'project',
        entityId: input.projectId,
        projectId: input.projectId,
        before: { deadline: before },
        after: { deadline: input.deadline },
        at: now,
      },
      { session },
    );
  });
  return null;
}

/**
 * Completes (closes) the project and pays the project credits: within and before the deadline, all milestones.
 * Returns an error message, or the rules earned.
 */
export async function completeProject(input: {
  projectId: ObjectId;
  actorId: string;
}): Promise<{ error: string } | { earned: CreditRuleId[] }> {
  const db = await getDb();
  const project = await db.collection<ProjectDoc>(COLLECTIONS.projects).findOne({ _id: input.projectId });
  if (!project) {
    return { error: 'This project no longer exists.' };
  }
  if (project.status === 'closed') {
    return { error: 'This project is already completed.' };
  }
  const now = new Date();
  const saved = await inTransaction(async (session, tx) => {
    const result = await tx
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .updateOne(
        { _id: project._id, status: { $ne: 'closed' } },
        { $set: { status: 'closed', completedAt: now, updatedAt: now } },
        { session },
      );
    if (result.modifiedCount === 0) {
      return false;
    }
    await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
      {
        actorId: input.actorId,
        action: 'project.completed',
        entityType: 'project',
        entityId: project._id,
        projectId: project._id,
        before: { status: project.status },
        after: { status: 'closed', deadline: project.deadline ?? null },
        at: now,
      },
      { session },
    );
    return true;
  });
  if (!saved) {
    return { error: 'Someone else completed this project a moment ago.' };
  }
  const releases = await db
    .collection<ReleaseDoc>(COLLECTIONS.releases)
    .find({ projectId: project._id }, { projection: { state: 1, releasedAt: 1, targetDate: 1 } })
    .toArray();
  let earned: CreditRuleId[] = [];
  await safelyAward('project completed', async () => {
    earned = await awardProjectCompleted({
      project: { ...project, scrumMasterIds: project.scrumMasterIds ?? [] },
      releases,
      actorId: input.actorId,
      at: now,
    });
  });
  return { earned };
}

/** "Mark released": the release (a milestone) is delivered today. */
export async function markReleaseReleased(input: {
  projectId: ObjectId;
  releaseNumber: number;
  actorId: string;
}): Promise<string | null> {
  const db = await getDb();
  const release = await db
    .collection<ReleaseDoc>(COLLECTIONS.releases)
    .findOne({ projectId: input.projectId, number: input.releaseNumber });
  if (!release) {
    return 'This release no longer exists.';
  }
  if (release.state === 'released') {
    return null;
  }
  const now = new Date();
  await inTransaction(async (session, tx) => {
    await tx
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .updateOne(
        { _id: release._id, state: { $ne: 'released' } },
        { $set: { state: 'released', releasedAt: now, updatedAt: now } },
        { session },
      );
    await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
      {
        actorId: input.actorId,
        action: 'release.released',
        entityType: 'release',
        entityId: release._id,
        projectId: input.projectId,
        before: { state: release.state },
        after: { state: 'released', targetDate: release.targetDate },
        at: now,
      },
      { session },
    );
  });
  return null;
}
