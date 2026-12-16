import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { PokerItem, PokerSessionDoc, ProjectDoc, SprintDoc, TaskDoc } from '@/lib/db/types';
import { listActivePeople } from '@/lib/authx/directory';
import { peopleById, type PersonRef } from '@/lib/services/tasks';
import { POKER_VOTE_SECONDS, summarizeVotes, type VoteSummary } from '@/lib/poker/cards';

/** Returned by an updatePokerSession change to leave the session as it is (nothing written, no error). */
export const POKER_NO_CHANGE = '__no_change__';
import type { TaskType } from '@/lib/tasks/constants';

const pokerSessions = async () => (await getDb()).collection<PokerSessionDoc>(COLLECTIONS.pokerSessions);

let indexesReady: Promise<unknown> | null = null;
function ensureIndexes() {
  indexesReady ??= pokerSessions()
    .then((collection) => collection.createIndex({ projectId: 1, state: 1, createdAt: -1 }))
    .catch((cause) => {
      indexesReady = null;
      throw cause;
    });
  return indexesReady;
}

async function findProject(projectCode: string) {
  return (await getDb())
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode }, { projection: { projectCode: 1, name: 1, statuses: 1, memberIds: 1 } });
}

// ---------------------------------------------------------------------------------------------------------------
// Starting a session

export interface PokerCandidate {
  id: string;
  taskCode: string;
  title: string;
  type: TaskType;
  storyPoints: number | null;
  assigneeId: string | null;
}

export interface PokerCandidateGroup {
  /** "R1 Sprint 3 (planned)" or "Backlog". */
  label: string;
  items: PokerCandidate[];
}

export interface PokerSetup {
  project: { projectCode: string; name: string };
  groups: PokerCandidateGroup[];
  people: { id: string; name: string; suggested: boolean }[];
}

/**
 * What the "start a session" form offers: open stories, bugs, spikes and tasks in the active and planned sprints
 * and the backlog (unestimated first), and every active user, with the project's members and the items'
 * assignees ticked.
 */
export async function getPokerSetup(projectCode: string): Promise<PokerSetup | null> {
  const project = await findProject(projectCode);
  if (!project) {
    return null;
  }
  const db = await getDb();
  const doneIds = project.statuses.filter((status) => status.category === 'done').map((status) => status.id);
  const sprints = await db
    .collection<SprintDoc>(COLLECTIONS.sprints)
    .find(
      { projectId: project._id, state: { $in: ['active', 'planned'] } },
      { projection: { name: 1, state: 1, startDate: 1 } },
    )
    .toArray();
  sprints.sort(
    (a, b) =>
      Number(a.state !== 'active') - Number(b.state !== 'active') ||
      (a.startDate?.getTime() ?? Infinity) - (b.startDate?.getTime() ?? Infinity),
  );
  const tasks = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find(
      {
        projectId: project._id,
        type: { $nin: ['epic', 'subtask'] },
        statusId: { $nin: doneIds },
        $or: [{ sprintId: null }, { sprintId: { $in: sprints.map((sprint) => sprint._id) } }],
      },
      { projection: { taskCode: 1, title: 1, type: 1, storyPoints: 1, assigneeId: 1, sprintId: 1, order: 1 } },
    )
    .sort({ order: 1 })
    .toArray();

  const toCandidate = (task: TaskDoc): PokerCandidate => ({
    id: task._id.toHexString(),
    taskCode: task.taskCode,
    title: task.title,
    type: task.type,
    storyPoints: task.storyPoints,
    assigneeId: task.assigneeId,
  });
  const unestimatedFirst = (a: PokerCandidate, b: PokerCandidate) =>
    Number(a.storyPoints !== null) - Number(b.storyPoints !== null);
  const groups: PokerCandidateGroup[] = [
    ...sprints.map((sprint) => ({
      label: `${sprint.name} (${sprint.state})`,
      items: tasks
        .filter((task) => task.sprintId?.equals(sprint._id))
        .map(toCandidate)
        .sort(unestimatedFirst),
    })),
    {
      label: 'Backlog',
      items: tasks
        .filter((task) => !task.sprintId)
        .map(toCandidate)
        .sort(unestimatedFirst),
    },
  ].filter((group) => group.items.length > 0);

  const suggested = new Set([...project.memberIds, ...tasks.map((task) => task.assigneeId).filter(Boolean)]);
  const people = (await listActivePeople())
    .map((person) => ({ id: person.id, name: person.name, suggested: suggested.has(person.id) }))
    .sort((a, b) => Number(b.suggested) - Number(a.suggested) || a.name.localeCompare(b.name));

  return { project: { projectCode: project.projectCode, name: project.name }, groups, people };
}

/** Creates a session with the first item open for voting. Returns its id, or an error message. */
export async function createPokerSession(input: {
  projectCode: string;
  name: string;
  facilitatorId: string;
  taskIds: string[];
  participantIds: string[];
}): Promise<{ id: string; projectId: ObjectId } | { error: string }> {
  const project = await findProject(input.projectCode);
  if (!project) {
    return { error: 'This project no longer exists.' };
  }
  const db = await getDb();
  const ids = input.taskIds.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  const found = await db
    .collection<TaskDoc>(COLLECTIONS.tasks)
    .find(
      { _id: { $in: ids }, projectId: project._id, type: { $nin: ['epic', 'subtask'] } },
      { projection: { _id: 1 } },
    )
    .toArray();
  // Keep the order the facilitator saw.
  const valid = ids.filter((id) => found.some((task) => task._id.equals(id)));
  if (valid.length === 0) {
    return { error: 'Choose at least one item to estimate.' };
  }
  const active = new Set((await listActivePeople()).map((person) => person.id));
  const participants = [...new Set([input.facilitatorId, ...input.participantIds])].filter((id) => active.has(id));

  await ensureIndexes();
  const now = new Date();
  const items: PokerItem[] = valid.map((taskId, index) => ({
    taskId,
    state: index === 0 ? 'voting' : 'pending',
    round: 1,
    votes: [],
    finalPoints: null,
    votingStartedAt: index === 0 ? now : null,
  }));
  const inserted = await (
    await pokerSessions()
  ).insertOne({
    _id: new ObjectId(),
    projectId: project._id,
    name: input.name,
    facilitatorId: input.facilitatorId,
    participantIds: participants,
    items,
    currentIndex: 0,
    state: 'active',
    version: 1,
    createdAt: now,
    updatedAt: now,
    endedAt: null,
  });
  return { id: inserted.insertedId.toHexString(), projectId: project._id };
}

// ---------------------------------------------------------------------------------------------------------------
// Session list

export interface PokerSessionSummary {
  id: string;
  name: string;
  state: PokerSessionDoc['state'];
  facilitator: PersonRef | null;
  items: number;
  estimated: number;
  participants: number;
  createdAt: Date;
}

export async function listPokerSessions(projectCode: string): Promise<{
  project: { projectCode: string; name: string };
  sessions: PokerSessionSummary[];
} | null> {
  const project = await findProject(projectCode);
  if (!project) {
    return null;
  }
  const sessions = await (
    await pokerSessions()
  )
    .find(
      { projectId: project._id },
      { projection: { items: 1, name: 1, state: 1, facilitatorId: 1, participantIds: 1, createdAt: 1 } },
    )
    .sort({ state: 1, createdAt: -1 })
    .limit(30)
    .toArray();
  const people = await peopleById(sessions.map((session) => session.facilitatorId));
  return {
    project: { projectCode: project.projectCode, name: project.name },
    sessions: sessions.map((session) => ({
      id: session._id.toHexString(),
      name: session.name,
      state: session.state,
      facilitator: people.get(session.facilitatorId) ?? null,
      items: session.items.length,
      estimated: session.items.filter((item) => item.state === 'estimated').length,
      participants: session.participantIds.length,
      createdAt: session.createdAt,
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The session room

export interface PokerVoter {
  person: PersonRef;
  voted: boolean;
  /** Only after the reveal, or the viewer's own vote. */
  value: string | null;
}

export interface PokerItemView {
  index: number;
  taskCode: string;
  title: string;
  type: TaskType;
  state: PokerItem['state'];
  round: number;
  finalPoints: number | null;
  /** Points on the ticket now (before this session, or as accepted). */
  currentPoints: number | null;
}

export interface PokerView {
  id: string;
  name: string;
  state: PokerSessionDoc['state'];
  version: number;
  project: { projectCode: string; name: string };
  facilitator: PersonRef | null;
  isFacilitator: boolean;
  isParticipant: boolean;
  items: PokerItemView[];
  current: (PokerItemView & { description: string; acceptanceCriteria: string }) | null;
  voters: PokerVoter[];
  myVote: string | null;
  /** When voting on the current item closes (ISO), while it is open. */
  votingEndsAt: string | null;
  /** Only once the current item is revealed. */
  summary: VoteSummary | null;
}

/**
 * The session as `viewerId` may see it. Votes are hidden until the facilitator reveals them: before that the
 * page only learns who has voted, never what (except the viewer's own card).
 */
export async function getPokerView(sessionId: string, viewerId: string): Promise<PokerView | null> {
  if (!ObjectId.isValid(sessionId)) {
    return null;
  }
  const session = await (await pokerSessions()).findOne({ _id: new ObjectId(sessionId) });
  if (!session) {
    return null;
  }
  const db = await getDb();
  const [project, tasks, people] = await Promise.all([
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .findOne({ _id: session.projectId }, { projection: { projectCode: 1, name: 1 } }),
    db
      .collection<TaskDoc>(COLLECTIONS.tasks)
      .find(
        { _id: { $in: session.items.map((item) => item.taskId) } },
        { projection: { taskCode: 1, title: 1, type: 1, storyPoints: 1, description: 1, acceptanceCriteria: 1 } },
      )
      .toArray(),
    peopleById([session.facilitatorId, ...session.participantIds]),
  ]);
  if (!project) {
    return null;
  }
  const taskById = new Map(tasks.map((task) => [task._id.toHexString(), task]));
  const items: PokerItemView[] = session.items.map((item, index) => {
    const task = taskById.get(item.taskId.toHexString());
    return {
      index,
      taskCode: task?.taskCode ?? '—',
      title: task?.title ?? 'A deleted item',
      type: task?.type ?? 'story',
      state: item.state,
      round: item.round,
      finalPoints: item.finalPoints,
      currentPoints: task?.storyPoints ?? null,
    };
  });
  const currentItem = session.state === 'active' ? session.items[session.currentIndex] : undefined;
  const currentTask = currentItem ? taskById.get(currentItem.taskId.toHexString()) : undefined;
  const revealed = currentItem?.state === 'revealed' || currentItem?.state === 'estimated';
  const voteOf = (personId: string) => currentItem?.votes.find((vote) => vote.personId === personId)?.value ?? null;

  const voters: PokerVoter[] = session.participantIds.map((personId) => {
    const value = voteOf(personId);
    return {
      person: people.get(personId) ?? { id: personId, name: 'Former user' },
      voted: value !== null,
      value: revealed || personId === viewerId ? value : null,
    };
  });
  const currentView = items[session.currentIndex];

  return {
    id: session._id.toHexString(),
    name: session.name,
    state: session.state,
    version: session.version,
    project: { projectCode: project.projectCode, name: project.name },
    facilitator: people.get(session.facilitatorId) ?? null,
    isFacilitator: session.facilitatorId === viewerId,
    isParticipant: session.participantIds.includes(viewerId),
    items,
    current:
      currentItem && currentView
        ? {
            ...currentView,
            description: currentTask?.description ?? '',
            acceptanceCriteria: currentTask?.acceptanceCriteria ?? '',
          }
        : null,
    voters,
    myVote: voteOf(viewerId),
    votingEndsAt:
      currentItem?.state === 'voting' && currentItem.votingStartedAt
        ? new Date(currentItem.votingStartedAt.getTime() + POKER_VOTE_SECONDS * 1000).toISOString()
        : null,
    summary: revealed && currentItem ? summarizeVotes(currentItem.votes.map((vote) => vote.value)) : null,
  };
}

/** The session's change counter, for the page's 2-second check; null when it no longer exists. */
export async function getPokerVersion(sessionId: string): Promise<number | null> {
  if (!ObjectId.isValid(sessionId)) {
    return null;
  }
  const session = await (
    await pokerSessions()
  ).findOne({ _id: new ObjectId(sessionId) }, { projection: { version: 1 } });
  return session?.version ?? null;
}

/**
 * Read-change-write with a version check, retried when someone else changed the session in between (two people
 * voting at the same moment). `change` edits the document in place and returns an error message to stop.
 */
export async function updatePokerSession(
  sessionId: string,
  change: (session: PokerSessionDoc) => string | null | Promise<string | null>,
): Promise<{ error: string } | { session: PokerSessionDoc }> {
  if (!ObjectId.isValid(sessionId)) {
    return { error: 'This session no longer exists.' };
  }
  const collection = await pokerSessions();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const session = await collection.findOne({ _id: new ObjectId(sessionId) });
    if (!session) {
      return { error: 'This session no longer exists.' };
    }
    const version = session.version;
    const error = await change(session);
    if (error === POKER_NO_CHANGE) {
      return { session };
    }
    if (error) {
      return { error };
    }
    const result = await collection.updateOne(
      { _id: session._id, version },
      {
        $set: {
          items: session.items,
          currentIndex: session.currentIndex,
          state: session.state,
          endedAt: session.endedAt,
          version: version + 1,
          updatedAt: new Date(),
        },
      },
    );
    if (result.modifiedCount === 1) {
      return { session: { ...session, version: version + 1 } };
    }
  }
  return { error: 'The session is busy. Try again.' };
}
