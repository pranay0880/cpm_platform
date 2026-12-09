import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, ProjectDoc, ProjectStatus, ReleaseDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { getPerson } from '@/lib/authx/directory';
import type { UserRole } from '@/lib/auth/roles';
import { PRIORITY_RANK, type TaskPriority, type TaskType } from '@/lib/tasks/constants';

const ACTIVITY_LIMIT = 25;
const WORK_LIMIT = 50;

export interface ProfileWorkItem {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  storyPoints: number | null;
  status: ProjectStatus | null;
  projectName: string;
}

export interface ProfileActivity {
  id: string;
  at: Date;
  /** e.g. "changed the status of", "commented on". */
  verb: string;
  /** The thing acted on, with a link when it still exists. */
  target: { label: string; href: string | null };
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string | null;
  jobTitle: string | null;
  team: string | null;
  managerName: string | null;
  stats: { open: number; inProgress: number; done: number; openPoints: number };
  openWork: ProfileWorkItem[];
  activity: ProfileActivity[];
}

const VERBS: Record<ActivityDoc['action'], string> = {
  'task.created': 'created',
  'task.status_changed': 'changed the status of',
  'task.commented': 'commented on',
  'task.sprint_changed': 'moved',
  'task.updated': 'updated',
  'task.subtask_added': 'added a sub-task to',
  'task.attachment_added': 'attached a file to',
  'task.attachment_removed': 'removed an attachment from',
  'project.created': 'created the project',
  'release.created': 'created the release',
  'sprint.created': 'created the sprint',
};

/** Everything the profile page shows for one person, or null if there is no such user. */
export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const db = await getDb();
  const id = userId;
  const user = await getPerson(userId);
  if (!user) {
    return null;
  }

  const [assigned, activity] = await Promise.all([
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ assigneeId: id, type: { $nin: ['epic'] } })
      .toArray(),
    db
      .collection<ActivityDoc>(COLLECTIONS.activity)
      .find({ actorId: id })
      .sort({ at: -1 })
      .limit(ACTIVITY_LIMIT)
      .toArray(),
  ]);

  // Projects for status lookups and names, plus the entities the activity mentions.
  const idsOf = (entityType: ActivityDoc['entityType']) =>
    activity.filter((entry) => entry.entityType === entityType).map((entry) => entry.entityId);
  const projectIds = [
    ...new Set([...assigned.map((task) => task.projectId), ...activity.map((entry) => entry.projectId)].map(String)),
  ].map((value) => new ObjectId(value));
  const [projects, activityTasks, releases, sprints] = await Promise.all([
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .find({ _id: { $in: projectIds } }, { projection: { name: 1, projectCode: 1, statuses: 1 } })
      .toArray(),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find({ _id: { $in: idsOf('task') } }, { projection: { taskCode: 1, title: 1 } })
      .toArray(),
    db
      .collection<ReleaseDoc>(COLLECTIONS.releases)
      .find({ _id: { $in: idsOf('release') } }, { projection: { number: 1, name: 1, projectId: 1 } })
      .toArray(),
    db
      .collection<SprintDoc>(COLLECTIONS.sprints)
      .find({ _id: { $in: idsOf('sprint') } }, { projection: { name: 1, projectId: 1 } })
      .toArray(),
  ]);
  const projectById = new Map(projects.map((project) => [project._id.toHexString(), project]));
  const statusOf = (task: TaskDoc) =>
    projectById.get(task.projectId.toHexString())?.statuses.find((status) => status.id === task.statusId) ?? null;

  const withStatus = assigned.map((task) => ({ task, status: statusOf(task) }));
  const open = withStatus
    .filter(({ status }) => status?.category !== 'done')
    .sort(
      (a, b) =>
        PRIORITY_RANK[b.task.priority] - PRIORITY_RANK[a.task.priority] ||
        b.task.updatedAt.getTime() - a.task.updatedAt.getTime(),
    );

  const taskById = new Map(activityTasks.map((task) => [task._id.toHexString(), task]));
  const releaseById = new Map(releases.map((release) => [release._id.toHexString(), release]));
  const sprintById = new Map(sprints.map((sprint) => [sprint._id.toHexString(), sprint]));
  const targetOf = (entry: ActivityDoc): ProfileActivity['target'] => {
    const key = entry.entityId.toHexString();
    const project = projectById.get(entry.projectId.toHexString());
    switch (entry.entityType) {
      case 'task': {
        const task = taskById.get(key);
        return task
          ? { label: `${task.taskCode} ${task.title}`, href: `/tasks/${task.taskCode}` }
          : { label: 'a deleted item', href: null };
      }
      case 'project':
        return project
          ? { label: project.name, href: `/projects/${project.projectCode}` }
          : { label: 'a deleted project', href: null };
      case 'release': {
        const release = releaseById.get(key);
        return release && project
          ? {
              label: `R${release.number} ${release.name}`,
              href: `/projects/${project.projectCode}/releases/${release.number}`,
            }
          : { label: 'a deleted release', href: null };
      }
      case 'sprint': {
        const sprint = sprintById.get(key);
        return sprint && project
          ? { label: sprint.name, href: `/projects/${project.projectCode}/board?sprint=${key}` }
          : { label: 'a deleted sprint', href: null };
      }
      default:
        return { label: 'an item', href: null };
    }
  };

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    jobTitle: user.jobTitle,
    team: user.team,
    managerName: user.managerName,
    stats: {
      open: open.length,
      inProgress: open.filter(({ status }) => status?.category === 'in_progress').length,
      done: withStatus.length - open.length,
      openPoints: open.reduce((sum, { task }) => sum + (task.storyPoints ?? 0), 0),
    },
    openWork: open.slice(0, WORK_LIMIT).map(({ task, status }) => ({
      taskCode: task.taskCode,
      title: task.title,
      type: task.type,
      priority: task.priority,
      storyPoints: task.storyPoints,
      status,
      projectName: projectById.get(task.projectId.toHexString())?.name ?? '',
    })),
    activity: activity.map((entry) => ({
      id: entry._id.toHexString(),
      at: entry.at,
      verb: VERBS[entry.action] ?? 'changed',
      target: targetOf(entry),
    })),
  };
}
