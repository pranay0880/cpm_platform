import 'server-only';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, TaskDoc } from '@/lib/db/types';
import { listActivePeople as listAuthxPeople } from '@/lib/authx/directory';

export interface CreateOptions {
  projects: { projectCode: string; name: string }[];
  epics: { id: string; taskCode: string; title: string; projectCode: string }[];
  people: { id: string; name: string }[];
}

/** Choices for the Create work item form. */
export async function getCreateOptions(): Promise<CreateOptions> {
  const db = await getDb();
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ template: { $exists: true }, status: { $ne: 'archived' } }, { projection: { projectCode: 1, name: 1 } })
    .sort({ name: 1 })
    .toArray();
  const codeById = new Map(projects.map((project) => [project._id.toHexString(), project.projectCode]));

  const [epics, people] = await Promise.all([
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { type: 'epic', projectId: { $in: projects.map((project) => project._id) } },
        { projection: { taskCode: 1, title: 1, projectId: 1 } },
      )
      .sort({ seq: 1 })
      .toArray(),
    listAuthxPeople(),
  ]);

  return {
    projects: projects.map((project) => ({ projectCode: project.projectCode, name: project.name })),
    epics: epics.map((epic) => ({
      id: epic._id.toHexString(),
      taskCode: epic.taskCode,
      title: epic.title,
      projectCode: codeById.get(epic.projectId.toHexString()) ?? '',
    })),
    people: people.map((person) => ({ id: person.id, name: person.name })),
  };
}

/** Active people, by name (for assignee lists). */
export async function listActivePeople(): Promise<{ id: string; name: string }[]> {
  return (await listAuthxPeople()).map((person) => ({ id: person.id, name: person.name }));
}
