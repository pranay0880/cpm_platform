'use server';

import type { Filter } from 'mongodb';
import { requireUser } from '@/lib/auth/dal';
import { escapeRegex, searchPeople } from '@/lib/authx/directory';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, TaskDoc } from '@/lib/db/types';
import type { TaskType } from '@/lib/tasks/constants';

const MAX_QUERY = 80;
const TASK_LIMIT = 8;
const PROJECT_LIMIT = 5;
const PEOPLE_LIMIT = 5;
/** A key like "P1-0004", or the start of one ("p1-4", "P1-"). */
const KEY_PREFIX = /^p(\d+)-(\d*)$/i;

export interface SearchResults {
  tasks: { taskCode: string; title: string; type: TaskType; projectCode: string; done: boolean }[];
  projects: { projectCode: string; name: string }[];
  people: { id: string; name: string; email: string; jobTitle: string | null }[];
}

const EMPTY: SearchResults = { tasks: [], projects: [], people: [] };

/** Tickets (by key or title), projects (by name or key) and people (by name, email or EmpId). */
export async function searchEverything(query: string): Promise<SearchResults> {
  await requireUser();
  const text = typeof query === 'string' ? query.trim().slice(0, MAX_QUERY) : '';
  if (!text) {
    return EMPTY;
  }

  const db = await getDb();
  const contains = { $regex: escapeRegex(text), $options: 'i' };
  const key = KEY_PREFIX.exec(text);
  // "P1-4" also finds "P1-0004": compare the number part, not the padded text.
  const keyFilter: Filter<TaskDoc>[] = key ? [{ taskCode: { $regex: `^P${key[1]}-0*${key[2]}`, $options: 'i' } }] : [];

  const [tasks, projects, people] = await Promise.all([
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { type: { $exists: true }, $or: [...keyFilter, { taskCode: contains }, { title: contains }] },
        { projection: { taskCode: 1, title: 1, type: 1, projectId: 1, statusId: 1 } },
      )
      .sort({ updatedAt: -1 })
      .limit(TASK_LIMIT)
      .toArray(),
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .find(
        { template: { $exists: true }, $or: [{ name: contains }, { projectCode: contains }] },
        { projection: { projectCode: 1, name: 1 } },
      )
      .limit(PROJECT_LIMIT)
      .toArray(),
    searchPeople(text, PEOPLE_LIMIT),
  ]);

  // Project keys and done statuses for the matched tasks.
  const taskProjects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ _id: { $in: tasks.map((task) => task.projectId) } }, { projection: { projectCode: 1, statuses: 1 } })
    .toArray();
  const projectById = new Map(taskProjects.map((project) => [project._id.toHexString(), project]));

  // An exact key match first, then the rest by most recently updated.
  const upper = text.toUpperCase();
  const sortedTasks = [...tasks].sort((a, b) => Number(b.taskCode === upper) - Number(a.taskCode === upper));

  return {
    tasks: sortedTasks.map((task) => {
      const project = projectById.get(task.projectId.toHexString());
      const status = project?.statuses.find((item) => item.id === task.statusId);
      return {
        taskCode: task.taskCode,
        title: task.title,
        type: task.type,
        projectCode: project?.projectCode ?? '',
        done: status?.category === 'done',
      };
    }),
    projects: projects.map((project) => ({ projectCode: project.projectCode, name: project.name })),
    people: people.map((person) => ({
      id: person.id,
      name: person.name,
      email: person.email,
      jobTitle: person.jobTitle,
    })),
  };
}

const MENTION_LIMIT = 5;

export interface MentionCandidate {
  id: string;
  name: string;
  jobTitle: string | null;
  avatar: string | null;
}

/** People to suggest after "@" in a comment: active app users whose name, email or EmpId contains the text. */
export async function searchMentionPeople(query: string): Promise<MentionCandidate[]> {
  await requireUser();
  const text = typeof query === 'string' ? query.trim().slice(0, MAX_QUERY) : '';
  if (!text) {
    return [];
  }
  const people = await searchPeople(text, MENTION_LIMIT);
  return people.map((person) => ({
    id: person.id,
    name: person.name,
    jobTitle: person.jobTitle,
    avatar: person.avatar,
  }));
}
