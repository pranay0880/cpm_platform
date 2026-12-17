import { PERSON_ID_PATTERN } from '@/lib/people/person-id';
import 'server-only';
import { ObjectId, type Filter } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, ProjectStatus, ReleaseDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { findPeople } from '@/lib/authx/directory';
import { TASK_TYPES, type TaskPriority, type TaskType } from '@/lib/tasks/constants';
import { isAwaitingApproval } from '@/lib/tasks/approval';

const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const UNASSIGNED = 'none';

/** Quick filters, as read from the URL. Unknown values are ignored. */
export interface BoardFilters {
  /** A user id, or UNASSIGNED. */
  assignee: string | null;
  type: TaskType | null;
  mine: boolean;
  recent: boolean;
  /** A sprint id: show only that sprint's tasks. */
  sprint: string | null;
  /** A release id: show only that release's tasks. */
  release: string | null;
  /** Status ids whose columns are collapsed. */
  collapsed: string[];
}

export interface BoardCard {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  epicTitle: string | null;
  releaseName: string | null;
  /** First line of the description, if any. */
  summaryLine: string | null;
  storyPoints: number | null;
  assigneeName: string | null;
  assigneeId: string | null;
  assigneeAvatar: string | null;
  done: boolean;
  /** In an approval status without an approval yet: it can't be dragged until approved or rejected. */
  awaitingApproval: boolean;
  /** The blocker's reason, while something blocks the work. */
  blockedReason: string | null;
}

export interface BoardLane {
  /** User id, or UNASSIGNED. */
  key: string;
  name: string;
  /** The person's avatar (null for Unassigned, or initials). */
  avatar: string | null;
  total: number;
  cardsByStatus: Record<string, BoardCard[]>;
}

export interface Board {
  project: { name: string; projectCode: string; scrumMasterIds: string[] };
  /** Set when the board is filtered to one sprint. */
  sprint: {
    id: string;
    name: string;
    goal: string;
    state: SprintDoc['state'];
    startDate: Date | null;
    endDate: Date | null;
  } | null;
  /** The project's sprints that are not closed, active first (for the sprint switcher). */
  sprints: { id: string; name: string; state: SprintDoc['state'] }[];
  /** Set when the board is filtered to one release. */
  release: { id: string; name: string } | null;
  columns: (ProjectStatus & { count: number })[];
  lanes: BoardLane[];
  /** Everyone who has a task on this project (for the assignee quick filters). */
  assignees: { id: string; name: string; avatar: string | null }[];
}

export function parseBoardFilters(params: Record<string, string | string[] | undefined>): BoardFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;
  const assignee = first(params.assignee);
  const type = first(params.type);
  const sprint = first(params.sprint);
  const release = first(params.release);
  return {
    assignee: assignee === UNASSIGNED || (assignee && PERSON_ID_PATTERN.test(assignee)) ? assignee : null,
    type: TASK_TYPES.find((value) => value === type) ?? null,
    mine: first(params.mine) === '1',
    recent: first(params.recent) === '1',
    sprint: sprint && ObjectId.isValid(sprint) ? sprint : null,
    release: release && ObjectId.isValid(release) ? release : null,
    collapsed: (first(params.collapsed) ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => /^[\w-]{1,40}$/.test(id)),
  };
}

/** Board for one project: status columns × assignee lanes. Everyone can view every board. */
export async function getBoard(projectCode: string, filters: BoardFilters, userId: string): Promise<Board | null> {
  const db = await getDb();
  // `template` filter keeps the earlier build's project documents (same collection) out.
  const project = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } });
  if (!project) {
    return null;
  }

  const tasks = db.collection<TaskDoc>(COLLECTIONS.tasks);
  const base: Filter<TaskDoc> = {
    projectId: project._id,
    type: { $ne: 'epic' },
  };
  const allAssigneeIds = (await tasks.distinct('assigneeId', base)).filter(
    (id): id is string => typeof id === 'string' && id.length > 0,
  );

  const sprint = filters.sprint
    ? await db
        .collection<SprintDoc>(COLLECTIONS.sprints)
        .findOne({ _id: new ObjectId(filters.sprint), projectId: project._id })
    : null;

  const query: Filter<TaskDoc> = { ...base };
  const release =
    !sprint && filters.release
      ? await db.collection<ReleaseDoc>(COLLECTIONS.releases).findOne({
          _id: new ObjectId(filters.release),
          projectId: project._id,
        })
      : null;
  if (sprint) {
    query.sprintId = sprint._id;
  } else if (release) {
    query.releaseId = release._id;
  }
  if (filters.type) {
    query.type = filters.type;
  }
  if (filters.mine) {
    query.assigneeId = userId;
  } else if (filters.assignee === UNASSIGNED) {
    query.assigneeId = null;
  } else if (filters.assignee) {
    query.assigneeId = filters.assignee;
  }
  if (filters.recent) {
    // Database clock, not Date.now(): reading the time during render is an "unstable value" under cacheComponents.
    query.$expr = { $gte: ['$updatedAt', { $subtract: ['$$NOW', RECENT_WINDOW_MS] }] };
  }
  const matching = await tasks.find(query).sort({ order: 1, createdAt: 1 }).toArray();

  const users = [...(await findPeople(allAssigneeIds)).values()];
  const nameById = new Map(users.map((user) => [user.id, user.name]));
  const avatarById = new Map(users.map((user) => [user.id, user.avatar]));

  const epicIds = [...new Set(matching.flatMap((task) => (task.epicId ? [task.epicId.toHexString()] : [])))];
  const releaseIds = [...new Set(matching.flatMap((task) => (task.releaseId ? [task.releaseId.toHexString()] : [])))];
  const [epicDocs, releaseDocs] = await Promise.all([
    epicIds.length
      ? tasks.find({ _id: { $in: epicIds.map((id) => new ObjectId(id)) } }, { projection: { title: 1 } }).toArray()
      : [],
    releaseIds.length
      ? db
          .collection<ReleaseDoc>(COLLECTIONS.releases)
          .find({ _id: { $in: releaseIds.map((id) => new ObjectId(id)) } }, { projection: { number: 1, name: 1 } })
          .toArray()
      : [],
  ]);
  const epicTitleById = new Map(epicDocs.map((epic) => [epic._id.toHexString(), epic.title]));
  const releaseNameById = new Map(releaseDocs.map((doc) => [doc._id.toHexString(), `R${doc.number} ${doc.name}`]));
  const doneStatuses = new Set(
    project.statuses.filter((status) => status.category === 'done').map((status) => status.id),
  );

  const columns = [...project.statuses].sort((a, b) => a.order - b.order);
  const lanes = new Map<string, BoardLane>();
  for (const task of matching) {
    const key = task.assigneeId ?? UNASSIGNED;
    let lane = lanes.get(key);
    if (!lane) {
      lane = {
        key,
        name: key === UNASSIGNED ? 'Unassigned' : (nameById.get(key) ?? 'Former user'),
        avatar: key === UNASSIGNED ? null : (avatarById.get(key) ?? null),
        total: 0,
        cardsByStatus: Object.fromEntries(columns.map((column) => [column.id, [] as BoardCard[]])),
      };
      lanes.set(key, lane);
    }
    lane.total += 1;
    (lane.cardsByStatus[task.statusId] ??= []).push({
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      priority: task.priority,
      epicTitle: task.epicId ? (epicTitleById.get(task.epicId.toHexString()) ?? null) : null,
      releaseName: task.releaseId ? (releaseNameById.get(task.releaseId.toHexString()) ?? null) : null,
      summaryLine:
        task.description
          ?.split(/\r?\n/)
          .find((line) => line.trim())
          ?.trim() ?? null,
      storyPoints: task.storyPoints ?? null,
      assigneeName: lane.key === UNASSIGNED ? null : lane.name,
      assigneeId: lane.key === UNASSIGNED ? null : lane.key,
      assigneeAvatar: lane.key === UNASSIGNED ? null : (avatarById.get(lane.key) ?? null),
      done: doneStatuses.has(task.statusId),
      awaitingApproval: isAwaitingApproval(task, project.statuses),
      blockedReason: task.blocked?.reason ?? null,
    });
  }

  const openSprints = await db
    .collection<SprintDoc>(COLLECTIONS.sprints)
    .find({ projectId: project._id, state: { $ne: 'closed' } }, { projection: { name: 1, state: 1, startDate: 1 } })
    .sort({ startDate: 1, createdAt: 1 })
    .toArray();
  const sprintOptions = openSprints
    .sort((a, b) => Number(b.state === 'active') - Number(a.state === 'active'))
    .map((item) => ({ id: item._id.toHexString(), name: item.name, state: item.state }));

  const sortedLanes = [...lanes.values()].sort((a, b) =>
    a.key === UNASSIGNED ? 1 : b.key === UNASSIGNED ? -1 : a.name.localeCompare(b.name),
  );

  return {
    project: { name: project.name, projectCode: project.projectCode, scrumMasterIds: project.scrumMasterIds ?? [] },
    sprint: sprint
      ? {
          id: sprint._id.toHexString(),
          name: sprint.name,
          goal: sprint.goal,
          state: sprint.state,
          startDate: sprint.startDate,
          endDate: sprint.endDate,
        }
      : null,
    sprints: sprintOptions,
    release: release
      ? {
          id: release._id.toHexString(),
          name: `R${release.number} ${release.name}`,
        }
      : null,
    columns: columns.map((column) => ({
      ...column,
      count: matching.filter((task) => task.statusId === column.id).length,
    })),
    lanes: sortedLanes,
    assignees: users
      .map((user) => ({ id: user.id, name: user.name, avatar: user.avatar }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** A project on the Projects page (new-format projects only). */
export interface ProjectCard {
  projectCode: string;
  name: string;
  description: string;
  template: ProjectDoc['template'];
  status: ProjectDoc['status'];
  deadline: Date | null;
  taskCount: number;
  /** Work items by status category. */
  todo: number;
  inProgress: number;
  done: number;
  activeSprint: { name: string; endDate: Date | null } | null;
  scrumMasters: { id: string; name: string; avatar: string | null }[];
  /** People with tickets in the project (assignees), most first; up to 5. */
  people: { id: string; name: string; avatar: string | null }[];
  peopleCount: number;
}

/** Every project that isn't archived, with its progress, active sprint and team, for the Projects page. */
export async function listProjects(): Promise<ProjectCard[]> {
  const db = await getDb();
  const projects = await db
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .find({ template: { $exists: true }, status: { $ne: 'archived' } })
    .sort({ name: 1 })
    .toArray();
  const ids = projects.map((project) => project._id);
  const [byStatus, byAssignee, sprints] = await Promise.all([
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .aggregate<{ _id: { projectId: ObjectId; statusId: string }; total: number }>([
        { $match: { projectId: { $in: ids } } },
        { $group: { _id: { projectId: '$projectId', statusId: '$statusId' }, total: { $sum: 1 } } },
      ])
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .aggregate<{ _id: { projectId: ObjectId; assigneeId: string }; total: number }>([
        { $match: { projectId: { $in: ids }, assigneeId: { $type: 'string' } } },
        { $group: { _id: { projectId: '$projectId', assigneeId: '$assigneeId' }, total: { $sum: 1 } } },
        { $sort: { total: -1 } },
      ])
      .toArray(),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ projectId: { $in: ids }, state: 'active' }, { projection: { projectId: 1, name: 1, endDate: 1 } })
      .toArray(),
  ]);
  const people = await findPeople([
    ...projects.flatMap((project) => project.scrumMasterIds ?? []),
    ...byAssignee.map((row) => row._id.assigneeId),
  ]);
  const ref = (id: string) => {
    const person = people.get(id);
    return person ? { id, name: person.name, avatar: person.avatar } : null;
  };

  return projects.map((project) => {
    const categoryOf = new Map(project.statuses.map((status) => [status.id, status.category]));
    let todo = 0;
    let inProgress = 0;
    let done = 0;
    for (const row of byStatus) {
      if (!row._id.projectId.equals(project._id)) continue;
      const category = categoryOf.get(row._id.statusId) ?? 'todo';
      if (category === 'done') done += row.total;
      else if (category === 'in_progress') inProgress += row.total;
      else todo += row.total;
    }
    const assignees = byAssignee.filter((row) => row._id.projectId.equals(project._id));
    const sprint = sprints.find((item) => item.projectId.equals(project._id));
    return {
      projectCode: project.projectCode,
      name: project.name,
      description: project.description ?? '',
      template: project.template,
      status: project.status,
      deadline: project.deadline ?? null,
      taskCount: todo + inProgress + done,
      todo,
      inProgress,
      done,
      activeSprint: sprint ? { name: sprint.name, endDate: sprint.endDate ?? null } : null,
      scrumMasters: (project.scrumMasterIds ?? []).flatMap((id) => ref(id) ?? []),
      people: assignees.slice(0, 5).flatMap((row) => ref(row._id.assigneeId) ?? []),
      peopleCount: assignees.length,
    };
  });
}
