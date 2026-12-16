import 'server-only';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { getSprintReport, type SprintBurndown } from '@/lib/services/sprint-reports';
import { peopleById, type PersonRef } from '@/lib/services/tasks';
import { sprintTimeLeft, type SprintTimeLeft } from '@/lib/sprints/time-left';
import type { TaskType } from '@/lib/tasks/constants';

const TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const READY_LIMIT = 20;

export interface SprintHealth {
  projectCode: string;
  projectName: string;
  sprintId: string;
  sprintName: string;
  goal: string;
  timeLeft: SprintTimeLeft | null;
  /** Work items (no epics or sub-tasks) in the sprint. */
  items: { total: number; done: number; inProgress: number; todo: number };
  committedPoints: number | null;
  completedPoints: number;
  remainingPoints: number;
  /** Points added after the sprint started. */
  addedPoints: number;
  /** Null when the report can't build one (e.g. no dates). */
  burndown: SprintBurndown['burndown'] | null;
}

export interface ReadyToClose {
  taskCode: string;
  title: string;
  type: TaskType;
  storyPoints: number | null;
  projectCode: string;
  subtasks: number;
  assignee: PersonRef | null;
  /** When the last sub-task changed: roughly how long it has been waiting. */
  readySince: Date;
}

export interface TeamLoadRow {
  person: PersonRef | null;
  sprintName: string;
  projectCode: string;
  items: number;
  openPoints: number;
  donePoints: number;
  inProgress: number;
}

export interface ScrumDashboard {
  /** True when the user isn't listed as Scrum Master on any project, so every project is shown. */
  allProjects: boolean;
  sprints: SprintHealth[];
  readyToClose: ReadyToClose[];
  readyTotal: number;
  teamLoad: TeamLoadRow[];
}

/**
 * The Scrum Master dashboard: active sprints, items waiting to be closed and per-person load, for the projects
 * the user runs (ProjectDoc.scrumMasterIds), or for every project until they are assigned to any.
 */
export async function getScrumDashboard(userId: string, now: Date): Promise<ScrumDashboard> {
  const db = await getDb();
  const projectsCol = db.collection<ProjectDoc>(COLLECTIONS.projects);
  const projection = { projectCode: 1, name: 1, statuses: 1 };
  let projects = await projectsCol
    .find({ scrumMasterIds: userId, status: { $nin: ['archived', 'closed'] } }, { projection })
    .toArray();
  const allProjects = projects.length === 0;
  if (allProjects) {
    projects = await projectsCol.find({ status: { $nin: ['archived', 'closed'] } }, { projection }).toArray();
  }
  const projectIds = projects.map((project) => project._id);
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  const categoryOf = (task: Pick<TaskDoc, 'projectId' | 'statusId'>) =>
    projectById.get(task.projectId.toHexString())?.statuses.find((status) => status.id === task.statusId)?.category ??
    'todo';
  const doneIds = projects.flatMap((project) =>
    project.statuses.filter((status) => status.category === 'done').map((status) => status.id),
  );

  const [sprints, openParents] = await Promise.all([
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ projectId: { $in: projectIds }, state: 'active' })
      .sort({ endDate: 1 })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { projectId: { $in: projectIds }, type: { $nin: ['epic', 'subtask'] } },
        { projection: { taskCode: 1, title: 1, type: 1, storyPoints: 1, projectId: 1, statusId: 1, assigneeId: 1 } },
      )
      .toArray(),
  ]);

  // Sprint tasks for health and load; sub-tasks of open items for "ready to close".
  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  const openItems = openParents.filter((task) => categoryOf(task) !== 'done');
  const [sprintTasks, subtasks] = await Promise.all([
    tasks.find({ sprintId: { $in: sprints.map((sprint) => sprint._id) }, type: { $nin: ['epic'] } }).toArray(),
    tasks
      .find(
        { parentId: { $in: openItems.map((task) => task._id) } },
        { projection: { parentId: 1, statusId: 1, projectId: 1, updatedAt: 1 } },
      )
      .toArray(),
  ]);

  // Ready to close: open work items with at least one sub-task, all of them Done.
  const byParent = new Map<string, TaskDoc[]>();
  for (const sub of subtasks) {
    const key = sub.parentId?.toHexString();
    if (key) {
      byParent.set(key, [...(byParent.get(key) ?? []), sub]);
    }
  }
  const ready = openItems
    .map((task) => ({ task, subs: byParent.get(task._id.toHexString()) ?? [] }))
    .filter(({ subs }) => subs.length > 0 && subs.every((sub) => doneIds.includes(sub.statusId)))
    .map(({ task, subs }) => ({
      task,
      subtasks: subs.length,
      readySince: new Date(Math.max(...subs.map((sub) => sub.updatedAt.getTime()))),
    }))
    .sort((a, b) => a.readySince.getTime() - b.readySince.getTime());

  // Sprint health, one report per active sprint (few projects, so a handful of reports).
  const health = await Promise.all(
    sprints.map(async (sprint): Promise<SprintHealth> => {
      const project = projectById.get(sprint.projectId.toHexString());
      const items = sprintTasks.filter((task) => task.sprintId?.equals(sprint._id) && task.type !== 'subtask');
      const categories = items.map((task) => ({ task, category: categoryOf(task) }));
      const points = (list: typeof categories) => list.reduce((sum, { task }) => sum + (task.storyPoints ?? 0), 0);
      const report = project ? await getSprintReport(project.projectCode, sprint._id.toHexString()) : null;
      const panel =
        report?.current?.kind === 'burndown' && report.current.id === sprint._id.toHexString() ? report.current : null;
      const done = categories.filter(({ category }) => category === 'done');
      return {
        projectCode: project?.projectCode ?? '',
        projectName: project?.name ?? '',
        sprintId: sprint._id.toHexString(),
        sprintName: sprint.name,
        goal: sprint.goal,
        timeLeft: sprintTimeLeft(sprint, now, TIME_ZONE),
        items: {
          total: items.length,
          done: done.length,
          inProgress: categories.filter(({ category }) => category === 'in_progress').length,
          todo: categories.filter(({ category }) => category === 'todo').length,
        },
        committedPoints: sprint.committedPoints ?? null,
        completedPoints: points(done),
        remainingPoints: points(categories.filter(({ category }) => category !== 'done')),
        addedPoints: panel?.addedPoints ?? 0,
        burndown: panel?.burndown ?? null,
      };
    }),
  );

  // Team load: per person per active sprint, from work items (points live there) plus their sub-task count.
  const loadKey = (personId: string | null, sprintId: string) => `${personId ?? ''}:${sprintId}`;
  const load = new Map<string, Omit<TeamLoadRow, 'person'> & { personId: string | null }>();
  for (const task of sprintTasks) {
    const sprint = sprints.find((item) => task.sprintId?.equals(item._id));
    if (!sprint) {
      continue;
    }
    const key = loadKey(task.assigneeId, sprint._id.toHexString());
    const row = load.get(key) ?? {
      personId: task.assigneeId,
      sprintName: sprint.name,
      projectCode: projectById.get(sprint.projectId.toHexString())?.projectCode ?? '',
      items: 0,
      openPoints: 0,
      donePoints: 0,
      inProgress: 0,
    };
    const category = categoryOf(task);
    row.items += 1;
    if (category === 'in_progress') {
      row.inProgress += 1;
    }
    if (task.type !== 'subtask') {
      if (category === 'done') {
        row.donePoints += task.storyPoints ?? 0;
      } else {
        row.openPoints += task.storyPoints ?? 0;
      }
    }
    load.set(key, row);
  }

  const people = await peopleById([
    ...ready.map(({ task }) => task.assigneeId),
    ...[...load.values()].map((row) => row.personId),
  ]);
  const personOf = (id: string | null) => (id ? (people.get(id) ?? null) : null);

  return {
    allProjects,
    sprints: health,
    readyToClose: ready.slice(0, READY_LIMIT).map(({ task, subtasks: count, readySince }) => ({
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      storyPoints: task.storyPoints,
      projectCode: projectById.get(task.projectId.toHexString())?.projectCode ?? '',
      subtasks: count,
      assignee: personOf(task.assigneeId),
      readySince,
    })),
    readyTotal: ready.length,
    teamLoad: [...load.values()]
      .map(({ personId, ...row }) => ({ ...row, person: personOf(personId) }))
      // Unassigned last; otherwise most open points first.
      .sort((a, b) => Number(a.person === null) - Number(b.person === null) || b.openPoints - a.openPoints),
  };
}
