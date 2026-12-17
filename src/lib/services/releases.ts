import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, ProjectStatus, ReleaseDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { findPeople } from '@/lib/authx/directory';
import type { TaskPriority, TaskType } from '@/lib/tasks/constants';

export interface ProjectMenuItem {
  projectCode: string;
  name: string;
}

/** Projects for the header dropdown (new-format, not archived). */
export async function listProjectMenu(): Promise<ProjectMenuItem[]> {
  const projects = await (
    await getDb()
  )
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ template: { $exists: true }, status: { $ne: 'archived' } }, { projection: { projectCode: 1, name: 1 } })
    .sort({ name: 1 })
    .toArray();
  return projects.map((project) => ({ projectCode: project.projectCode, name: project.name }));
}

export interface SprintSummary {
  id: string;
  label: string;
  name: string;
  state: SprintDoc['state'];
  startDate: Date | null;
  endDate: Date | null;
  taskCount: number;
}

export interface ReleaseProgress {
  done: number;
  inProgress: number;
  todo: number;
}

export interface ReleaseSummary {
  id: string;
  number: number;
  label: string;
  name: string;
  description: string;
  state: ReleaseDoc['state'];
  startDate: Date | null;
  targetDate: Date | null;
  /** Work items in the release (epics not counted), by status category. */
  progress: ReleaseProgress;
  sprints: SprintSummary[];
  epics: { taskCode: string; title: string }[];
}

export interface ProjectReleases {
  project: { projectCode: string; name: string; description: string; scrumMasterIds: string[] };
  releases: ReleaseSummary[];
}

/** One project's releases, each with its sprints and epics. Everyone can view every project. */
export async function getProjectReleases(projectCode: string): Promise<ProjectReleases | null> {
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } });
  if (!project) {
    return null;
  }

  const [releases, sprints, epics, sprintCounts, releaseTasks] = await Promise.all([
    db.collection<ReleaseDoc>(COLLECTIONS.releases).find({ projectId: project._id }).sort({ number: 1 }).toArray(),
    db.collection<SprintDoc>(COLLECTIONS.sprints).find({ projectId: project._id }).sort({ number: 1 }).toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ projectId: project._id, type: 'epic' }, { projection: { taskCode: 1, title: 1, releaseIds: 1 } })
      .sort({ seq: 1 })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .aggregate<{ _id: ObjectId; total: number }>([
        { $match: { projectId: project._id, sprintId: { $type: 'objectId' } } },
        { $group: { _id: '$sprintId', total: { $sum: 1 } } },
      ])
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { projectId: project._id, releaseId: { $type: 'objectId' }, type: { $ne: 'epic' } },
        { projection: { releaseId: 1, statusId: 1 } },
      )
      .toArray(),
  ]);
  const categoryByStatus = new Map(project.statuses.map((status) => [status.id, status.category]));
  const progressOf = (releaseId: ObjectId): ReleaseProgress => {
    const progress = { done: 0, inProgress: 0, todo: 0 };
    for (const task of releaseTasks) {
      if (!task.releaseId?.equals(releaseId)) {
        continue;
      }
      const category = categoryByStatus.get(task.statusId);
      if (category === 'done') {
        progress.done += 1;
      } else if (category === 'in_progress') {
        progress.inProgress += 1;
      } else {
        progress.todo += 1;
      }
    }
    return progress;
  };
  const countBySprint = new Map(sprintCounts.map((count) => [count._id.toHexString(), count.total]));

  return {
    project: {
      projectCode: project.projectCode,
      name: project.name,
      description: project.description,
      scrumMasterIds: project.scrumMasterIds ?? [],
    },
    releases: releases.map((release) => ({
      id: release._id.toHexString(),
      number: release.number,
      label: `R${release.number}`,
      name: release.name,
      description: release.description ?? '',
      state: release.state,
      startDate: release.startDate ?? null,
      targetDate: release.targetDate,
      progress: progressOf(release._id),
      sprints: sprints
        .filter((sprint) => sprint.releaseId.equals(release._id))
        .map((sprint) => ({
          id: sprint._id.toHexString(),
          label: `R${release.number}S${sprint.number}`,
          name: sprint.name,
          state: sprint.state,
          startDate: sprint.startDate,
          endDate: sprint.endDate,
          taskCount: countBySprint.get(sprint._id.toHexString()) ?? 0,
        })),
      epics: epics
        .filter((epic) => epic.releaseIds?.some((id) => id.equals(release._id)))
        .map((epic) => ({ taskCode: epic.taskCode, title: epic.title })),
    })),
  };
}

export interface OpenSprint {
  id: string;
  name: string;
  state: SprintDoc['state'];
  projectCode: string;
  projectName: string;
}

/** Sprints that are not closed, across all projects, for the header's Sprint menu. Active first, then by project. */
export async function listOpenSprints(): Promise<OpenSprint[]> {
  const db = await getDb();
  const sprints = await db
    .collection<SprintDoc>(COLLECTIONS.sprints)
    .find({ state: { $ne: 'closed' } })
    .sort({ startDate: 1, number: 1 })
    .toArray();
  if (sprints.length === 0) {
    return [];
  }
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ _id: { $in: sprints.map((sprint) => sprint.projectId) } }, { projection: { projectCode: 1, name: 1 } })
    .toArray();
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  return sprints
    .flatMap((sprint) => {
      const project = projectById.get(sprint.projectId.toHexString());
      return project
        ? [
            {
              id: sprint._id.toHexString(),
              name: sprint.name,
              state: sprint.state,
              projectCode: project.projectCode,
              projectName: project.name,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        Number(b.state === 'active') - Number(a.state === 'active') || a.projectName.localeCompare(b.projectName),
    );
}

/** Sprint name for a sprint id, scoped to its project (used by the board and task page). */
export async function getSprintName(sprintId: string, projectId?: ObjectId): Promise<string | null> {
  if (!ObjectId.isValid(sprintId)) {
    return null;
  }
  const sprint = await (
    await getDb()
  )
    .collection<SprintDoc>(COLLECTIONS.sprints)
    .findOne({ _id: new ObjectId(sprintId), ...(projectId ? { projectId } : {}) }, { projection: { name: 1 } });
  return sprint?.name ?? null;
}

export const RELEASE_VIEWS = ['all', 'done', 'in_progress', 'todo'] as const;
export type ReleaseView = (typeof RELEASE_VIEWS)[number];

export interface ReleaseTaskRow {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  assigneeName: string | null;
  status: ProjectStatus | null;
}

export interface ReleaseDetail {
  project: { projectCode: string; name: string };
  release: {
    label: string;
    name: string;
    description: string;
    state: ReleaseDoc['state'];
    startDate: Date | null;
    targetDate: Date | null;
  };
  progress: ReleaseProgress;
  rows: ReleaseTaskRow[];
}

/** One release with its work items (epics excluded), filtered by status category. */
export async function getReleaseDetail(
  projectCode: string,
  releaseNumber: number,
  view: ReleaseView,
): Promise<ReleaseDetail | null> {
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } });
  if (!project) {
    return null;
  }
  const release = await db
    .collection<ReleaseDoc>(COLLECTIONS.releases)
    .findOne({ projectId: project._id, number: releaseNumber });
  if (!release) {
    return null;
  }

  const tasks = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find({ projectId: project._id, releaseId: release._id, type: { $ne: 'epic' } })
    .sort({ seq: 1 })
    .toArray();
  const statusById = new Map(project.statuses.map((status) => [status.id, status]));
  const categoryOf = (task: TaskDoc) => statusById.get(task.statusId)?.category ?? 'todo';

  const progress = { done: 0, inProgress: 0, todo: 0 };
  for (const task of tasks) {
    const category = categoryOf(task);
    if (category === 'done') {
      progress.done += 1;
    } else if (category === 'in_progress') {
      progress.inProgress += 1;
    } else {
      progress.todo += 1;
    }
  }

  const visible = view === 'all' ? tasks : tasks.filter((task) => categoryOf(task) === view);
  const assigneeIds = visible.flatMap((task) => (task.assigneeId ? [task.assigneeId] : []));
  const people = await findPeople(assigneeIds);
  const nameById = new Map([...people].map(([id, person]) => [id, person.name]));

  return {
    project: { projectCode: project.projectCode, name: project.name },
    release: {
      label: `R${release.number}`,
      name: release.name,
      description: release.description ?? '',
      state: release.state,
      startDate: release.startDate ?? null,
      targetDate: release.targetDate,
    },
    progress,
    rows: visible.map((task) => ({
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      priority: task.priority,
      assigneeName: task.assigneeId ? (nameById.get(task.assigneeId) ?? null) : null,
      status: statusById.get(task.statusId) ?? null,
    })),
  };
}
