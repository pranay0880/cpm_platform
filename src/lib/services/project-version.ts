import 'server-only';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';

interface Summary {
  n: number;
  last: Date | null;
}

/**
 * A cheap "has anything changed?" marker for a project's board and backlog: how many tickets and
 * sprints it has and when each last changed, plus the project's own last change (workflow).
 * Open boards compare it every 30 s and reload only when it differs. Null when there is no such project.
 */
export async function getProjectVersion(projectCode: string): Promise<string | null> {
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } }, { projection: { _id: 1, updatedAt: 1 } });
  if (!project) {
    return null;
  }
  const group = [
    { $match: { projectId: project._id } },
    { $group: { _id: null, n: { $sum: 1 }, last: { $max: '$updatedAt' } } },
  ];
  const [tasks, sprints] = await Promise.all([
    db.collection<TaskDoc>(COLLECTIONS.tasks).aggregate<Summary>(group).next(),
    db.collection<SprintDoc>(COLLECTIONS.sprints).aggregate<Summary>(group).next(),
  ]);
  const part = (summary: Summary | null) => `${summary?.n ?? 0}:${summary?.last?.getTime() ?? 0}`;
  return `${part(tasks)}|${part(sprints)}|${project.updatedAt?.getTime() ?? 0}`;
}

/** The same marker across every project, for the cross-project backlog (/backlog). */
export async function getAllProjectsVersion(): Promise<string> {
  const db = await getDb();
  const group = [
    { $match: { projectId: { $exists: true } } },
    { $group: { _id: null, n: { $sum: 1 }, last: { $max: '$updatedAt' } } },
  ];
  const [tasks, sprints, projects] = await Promise.all([
    db.collection<TaskDoc>(COLLECTIONS.tasks).aggregate<Summary>(group).next(),
    db.collection<SprintDoc>(COLLECTIONS.sprints).aggregate<Summary>(group).next(),
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .aggregate<Summary>([
        { $match: { template: { $exists: true } } },
        { $group: { _id: null, n: { $sum: 1 }, last: { $max: '$updatedAt' } } },
      ])
      .next(),
  ]);
  const part = (summary: Summary | null) => `${summary?.n ?? 0}:${summary?.last?.getTime() ?? 0}`;
  return `${part(tasks)}|${part(sprints)}|${part(projects)}`;
}
