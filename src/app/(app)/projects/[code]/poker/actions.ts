'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canRunPoker } from '@/lib/auth/permissions';
import { getProjectRoles } from '@/lib/services/project-roles';
import type { SessionUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db/mongo';
import { inTransaction } from '@/lib/db/transaction';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, PokerItem, PokerSessionDoc, TaskDoc } from '@/lib/db/types';
import { createPokerSession, getPokerVersion, POKER_NO_CHANGE, updatePokerSession } from '@/lib/services/poker';
import { notify } from '@/lib/services/notifications';
import { announce } from '@/lib/services/teams';
import { isPokerCard, POKER_VOTE_SECONDS } from '@/lib/poker/cards';
import { formatDate } from '@/lib/format';

export interface PokerActionState {
  error?: string;
}

const GENERIC_ERROR = 'Something went wrong. Please try again.';

const startInput = z.object({
  name: z.string().trim().max(120, 'Use at most 120 characters.'),
  taskIds: z.array(z.string()).min(1, 'Choose at least one item to estimate.').max(50, 'Choose at most 50 items.'),
  participantIds: z.array(z.string()).max(100),
});

/** Bound to the project code: startPokerSession.bind(null, projectCode). Opens the new session's page. */
export async function startPokerSession(
  projectCode: string,
  _prev: PokerActionState | undefined,
  formData: FormData,
): Promise<PokerActionState> {
  const user = await requireUser();
  if (!canRunPoker(user, await getProjectRoles(projectCode))) {
    return { error: 'Only a Manager or this project’s Scrum Master can start planning poker.' };
  }
  const parsed = startInput.safeParse({
    name: formData.get('name') ?? '',
    taskIds: formData.getAll('taskId').map(String),
    participantIds: formData.getAll('participantId').map(String),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the form.' };
  }

  let sessionId: string;
  try {
    const name = parsed.data.name || `Estimation · ${formatDate(new Date())}`;
    const created = await createPokerSession({
      projectCode,
      name,
      facilitatorId: user.id,
      taskIds: parsed.data.taskIds,
      participantIds: parsed.data.participantIds,
    });
    if ('error' in created) {
      return { error: created.error };
    }
    sessionId = created.id;
    await notify({
      type: 'poker_started',
      actorId: user.id,
      recipients: parsed.data.participantIds,
      projectId: created.projectId,
      subject: name,
      detail: `${parsed.data.taskIds.length} ${parsed.data.taskIds.length === 1 ? 'item' : 'items'}`,
      href: `/projects/${projectCode}/poker/${sessionId}`,
    });
    announce({
      kind: 'poker',
      actorId: user.id,
      projectId: created.projectId,
      sessionName: name,
      detail: `${parsed.data.taskIds.length} ${parsed.data.taskIds.length === 1 ? 'item' : 'items'}`,
      href: `/projects/${projectCode}/poker/${sessionId}`,
    });
  } catch (cause) {
    console.error('startPokerSession failed', cause);
    return { error: GENERIC_ERROR };
  }
  redirect(`/projects/${projectCode}/poker/${sessionId}`);
}

/** The facilitator runs the session; a Manager can step in if they're away. */
function canControl(user: SessionUser, session: PokerSessionDoc): boolean {
  return session.facilitatorId === user.id || user.role === 'manager';
}

/** Opens a round of voting on the item, with a fresh timer. */
function startVoting(item: PokerItem): void {
  item.state = 'voting';
  item.votes = [];
  item.votingStartedAt = new Date();
}

/** True once the item's voting time is up (items from before the timer never time out). */
function timeIsUp(item: PokerItem, now = Date.now()): boolean {
  return Boolean(item.votingStartedAt) && now >= (item.votingStartedAt?.getTime() ?? 0) + POKER_VOTE_SECONDS * 1000;
}

/**
 * Opens the next pending item after `from` (wrapping round). When none is left, every item has points or was
 * skipped, so the session ends by itself and open pages go back to the session list.
 */
function openNextOrFinish(session: PokerSessionDoc, from: number): void {
  const count = session.items.length;
  for (let step = 1; step <= count; step += 1) {
    const index = (from + step) % count;
    const item = session.items[index];
    if (item?.state === 'pending') {
      startVoting(item);
      session.currentIndex = index;
      return;
    }
  }
  session.state = 'ended';
  session.endedAt = new Date();
}

/** Puts the item on the table back in the queue (its votes are dropped) unless it is already settled. */
function parkCurrent(session: PokerSessionDoc): void {
  const item = session.items[session.currentIndex];
  if (item && (item.state === 'voting' || item.state === 'revealed')) {
    item.state = 'pending';
    item.votes = [];
  }
}

async function run(
  sessionId: string,
  change: (session: PokerSessionDoc, user: SessionUser) => string | null | Promise<string | null>,
): Promise<PokerActionState> {
  const user = await requireUser();
  try {
    const result = await updatePokerSession(sessionId, (session) => {
      if (session.state !== 'active') {
        return 'This session has ended.';
      }
      return change(session, user);
    });
    if ('error' in result) {
      return { error: result.error };
    }
  } catch (cause) {
    console.error('planning poker action failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return {};
}

/** Lay a card, or change it, while the item is open for voting. */
export async function castVote(sessionId: string, value: string): Promise<PokerActionState> {
  if (!isPokerCard(value)) {
    return { error: 'Choose a card.' };
  }
  return run(sessionId, (session, user) => {
    if (!session.participantIds.includes(user.id)) {
      return 'You aren’t a voter in this session.';
    }
    const item = session.items[session.currentIndex];
    if (item?.state !== 'voting') {
      return 'Voting is closed for this item.';
    }
    if (timeIsUp(item)) {
      return 'Time is up for this item.';
    }
    item.votes = [...item.votes.filter((vote) => vote.personId !== user.id), { personId: user.id, value }];
    return null;
  });
}

/** Turn the cards over. */
export async function revealVotes(sessionId: string): Promise<PokerActionState> {
  return run(sessionId, (session, user) => {
    if (!canControl(user, session)) {
      return 'Only the facilitator can reveal the votes.';
    }
    const item = session.items[session.currentIndex];
    if (item?.state !== 'voting') {
      return 'There is nothing to reveal.';
    }
    if (item.votes.length === 0) {
      return 'Nobody has voted yet.';
    }
    item.state = 'revealed';
    return null;
  });
}

/** Clear the votes and vote again (a new round on the same item). */
export async function voteAgain(sessionId: string): Promise<PokerActionState> {
  return run(sessionId, (session, user) => {
    if (!canControl(user, session)) {
      return 'Only the facilitator can start a new round.';
    }
    const item = session.items[session.currentIndex];
    if (item?.state !== 'revealed' && item?.state !== 'voting') {
      return 'This item isn’t being voted on.';
    }
    item.round += 1;
    startVoting(item);
    return null;
  });
}

const pointsInput = z.coerce.number().int('Use a whole number.').min(0).max(999, 'Use at most 999.');

/** Accept an estimate: writes the ticket's story points (logged in its History) and opens the next item. */
export async function acceptEstimate(sessionId: string, points: number): Promise<PokerActionState> {
  const parsed = pointsInput.safeParse(points);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Choose the points.' };
  }
  return run(sessionId, async (session, user) => {
    if (!canControl(user, session)) {
      return 'Only the facilitator can accept an estimate.';
    }
    const item = session.items[session.currentIndex];
    if (item?.state !== 'revealed') {
      return 'Reveal the votes before accepting an estimate.';
    }
    const db = await getDb();
    const task = await db.collection<TaskDoc>(COLLECTIONS.tasks).findOne({ _id: item.taskId });
    if (!task) {
      return 'This item no longer exists. Skip it.';
    }
    // Written before the session is saved; if the save then loses a race it is retried and writes the same value.
    if (task.storyPoints !== parsed.data) {
      const now = new Date();
      await inTransaction(async (txSession, tx) => {
        await tx
          .collection<TaskDoc>(COLLECTIONS.tasks)
          .updateOne({ _id: task._id }, { $set: { storyPoints: parsed.data, updatedAt: now } }, { session: txSession });
        await tx.collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne(
          {
            actorId: user.id,
            action: 'task.updated',
            entityType: 'task',
            entityId: task._id,
            projectId: task.projectId,
            before: { storyPoints: task.storyPoints },
            after: { storyPoints: parsed.data },
            at: now,
          },
          { session: txSession },
        );
      });
    }
    item.state = 'estimated';
    item.finalPoints = parsed.data;
    openNextOrFinish(session, session.currentIndex);
    return null;
  });
}

/** Leave the item unestimated and move on. */
export async function skipItem(sessionId: string): Promise<PokerActionState> {
  return run(sessionId, (session, user) => {
    if (!canControl(user, session)) {
      return 'Only the facilitator can skip an item.';
    }
    const item = session.items[session.currentIndex];
    if (item?.state !== 'voting' && item?.state !== 'revealed') {
      return 'This item isn’t being voted on.';
    }
    item.state = 'skipped';
    item.votes = [];
    openNextOrFinish(session, session.currentIndex);
    return null;
  });
}

/** Put a different item on the table (including a skipped or estimated one, to vote on it again). */
export async function openItem(sessionId: string, index: number): Promise<PokerActionState> {
  return run(sessionId, (session, user) => {
    if (!canControl(user, session)) {
      return 'Only the facilitator can choose the item.';
    }
    const target = session.items[index];
    if (!target) {
      return 'That item is not in this session.';
    }
    if (index === session.currentIndex && (target.state === 'voting' || target.state === 'revealed')) {
      return null;
    }
    parkCurrent(session);
    target.round += 1;
    startVoting(target);
    session.currentIndex = index;
    return null;
  });
}

/** Close the session. Items not estimated keep their old points. */
export async function endSession(sessionId: string): Promise<PokerActionState> {
  return run(sessionId, (session, user) => {
    if (!canControl(user, session)) {
      return 'Only the facilitator can end the session.';
    }
    parkCurrent(session);
    session.state = 'ended';
    session.endedAt = new Date();
    return null;
  });
}

/**
 * Called by any open session page when the 2-minute timer runs out: turns the cards over if anyone voted.
 * The server checks the time itself, so an early call does nothing.
 */
export async function revealIfTimeUp(sessionId: string): Promise<PokerActionState> {
  return run(sessionId, (session) => {
    const item = session.items[session.currentIndex];
    if (item?.state !== 'voting' || !timeIsUp(item) || item.votes.length === 0) {
      return POKER_NO_CHANGE;
    }
    item.state = 'revealed';
    return null;
  });
}

/** For the session page's 2-second check. */
export async function checkPokerVersion(sessionId: string): Promise<number | null> {
  await requireUser();
  return getPokerVersion(sessionId);
}
