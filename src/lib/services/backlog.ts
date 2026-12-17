import 'server-only';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, ProjectStatus, SprintDoc, TaskDoc } from '@/lib/db/types';
import { findPeople } from '@/lib/authx/directory';
import { planNextSprint } from '@/lib/services/sprint-next';
import type { TaskPriority, TaskType } from '@/lib/tasks/constants';

export interface BacklogRow {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  status: ProjectStatus | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeAvatar: string | null;
  storyPoints: number | null;
  epicTitle: string | null;
}

export interface BacklogSection {
  /** Sprint id, or null for the backlog itself. */
  sprintId: string | null;
  name: string;
  state: SprintDoc['state'] | 'backlog';
  startDate: Date | null;
  endDate: Date | null;
  goal: string;
  rows: BacklogRow[];
  points: number;
  /** Active sprint only: the name "Create the next sprint" would give, e.g. "R1 Sprint 2". */
  nextSprintName: string | null;
}

export interface ProjectBacklog {
  project: { projectCode: string; name: string; scrumMasterIds: string[] };
  sections: BacklogSection[];
}

/**
 * Open sprints (active first, then planned) and the backlog for one project.
 * Lists work items only: epics are not planned into sprints, and sub-tasks follow their parent.
 */
export async function getProjectBacklog(projectCode: string): Promise<ProjectBacklog | null> {
  const db = await getDb();
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } });
  if (!project) {
    return null;
  }

  const [sprints, tasks, epics] = await Promise.all([
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ projectId: project._id, state: { $in: ['active', 'planned'] } })
      .sort({ startDate: 1, number: 1 })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ projectId: project._id, type: { $nin: ['epic', 'subtask'] } })
      .sort({ order: 1, seq: 1 })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ projectId: project._id, type: 'epic' }, { projection: { title: 1 } })
      .toArray(),
  ]);

  const assigneeIds = tasks.flatMap((task) => (task.assigneeId ? [task.assigneeId] : []));
  const people = await findPeople(assigneeIds);
  const nameById = new Map([...people].map(([id, person]) => [id, person.name]));
  const epicById = new Map(epics.map((epic) => [epic._id.toHexString(), epic.title]));
  const statusById = new Map(project.statuses.map((status) => [status.id, status]));
  const doneIds = new Set(project.statuses.filter((status) => status.category === 'done').map((status) => status.id));

  const toRow = (task: TaskDoc): BacklogRow => ({
    taskCode: task.taskCode,
    title: task.title,
    type: task.type,
    priority: task.priority,
    status: statusById.get(task.statusId) ?? null,
    assigneeId: task.assigneeId ?? null,
    assigneeName: task.assigneeId ? (nameById.get(task.assigneeId) ?? null) : null,
    assigneeAvatar: task.assigneeId ? (people.get(task.assigneeId)?.avatar ?? null) : null,
    storyPoints: task.storyPoints ?? null,
    epicTitle: task.epicId ? (epicById.get(task.epicId.toHexString()) ?? null) : null,
  });
  const sumPoints = (rows: BacklogRow[]) => rows.reduce((total, row) => total + (row.storyPoints ?? 0), 0);

  const openSprintIds = new Set(sprints.map((sprint) => sprint._id.toHexString()));
  const ordered = [...sprints].sort((a, b) => (a.state === b.state ? 0 : a.state === 'active' ? -1 : 1));
  const active = sprints.find((sprint) => sprint.state === 'active');
  const nextName = active ? (await planNextSprint(db, active)).name : null;
  const sections: BacklogSection[] = ordered.map((sprint) => {
    const rows = tasks.filter((task) => task.sprintId?.equals(sprint._id)).map(toRow);
    return {
      nextSprintName: sprint.state === 'active' ? nextName : null,
      sprintId: sprint._id.toHexString(),
      name: sprint.name,
      state: sprint.state,
      startDate: sprint.startDate,
      endDate: sprint.endDate,
      goal: sprint.goal,
      rows,
      points: sumPoints(rows),
    };
  });

  // Backlog: not in an open sprint and not finished (done work left in a closed sprint stays out).
  const backlogRows = tasks
    .filter((task) => !(task.sprintId && openSprintIds.has(task.sprintId.toHexString())))
    .filter((task) => !doneIds.has(task.statusId))
    .map(toRow);
  sections.push({
    sprintId: null,
    name: 'Backlog',
    state: 'backlog',
    startDate: null,
    endDate: null,
    goal: '',
    rows: backlogRows,
    nextSprintName: null,
    points: sumPoints(backlogRows),
  });

  return {
    project: { projectCode: project.projectCode, name: project.name, scrumMasterIds: project.scrumMasterIds ?? [] },
    sections,
  };
}
