import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { LeaveDoc, PersonId } from '@/lib/db/types';
import { findPeople, isActiveAppUser } from '@/lib/authx/directory';
import { LEAVE_TYPE_LABELS, MAX_LEAVE_DAYS, type LeaveType } from '@/lib/leave/rules';
import { leaveUpdated } from '@/lib/services/leave-updates';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface LeaveEntry {
  id: string;
  personId: PersonId;
  personName: string;
  start: Date;
  end: Date;
  type: LeaveType;
  note: string | null;
  createdById: PersonId;
  createdByName: string;
}

async function leaves() {
  return (await getDb()).collection<LeaveDoc>(COLLECTIONS.leaves);
}

/** "Annual leave", or "Annual leave: <note>". */
export function describeLeave(leave: { type: LeaveType; note: string | null }): string {
  return leave.note ? `${LEAVE_TYPE_LABELS[leave.type]}: ${leave.note}` : LEAVE_TYPE_LABELS[leave.type];
}

/**
 * Leave overlapping `from`..`to` (inclusive), earliest first. `personIds` limits it to those people;
 * null means everyone.
 */
export async function listLeaves(input: { from: Date; to: Date; personIds: PersonId[] | null }): Promise<LeaveEntry[]> {
  if (input.personIds?.length === 0) {
    return [];
  }
  const docs = await (
    await leaves()
  )
    .find({
      startDate: { $lte: input.to },
      endDate: { $gte: input.from },
      ...(input.personIds ? { personId: { $in: input.personIds } } : {}),
    })
    .sort({ startDate: 1, personId: 1 })
    .toArray();
  const people = await findPeople(docs.flatMap((doc) => [doc.personId, doc.createdBy]));
  return docs.map((doc) => ({
    id: doc._id.toHexString(),
    personId: doc.personId,
    personName: people.get(doc.personId)?.name ?? doc.personId,
    start: doc.startDate,
    end: doc.endDate,
    type: doc.type,
    note: doc.note ?? null,
    createdById: doc.createdBy,
    createdByName: people.get(doc.createdBy)?.name ?? doc.createdBy,
  }));
}

/** The person's leave covering `day`, if any. For the "due while on leave" warning on a ticket. */
export async function leaveOn(personId: PersonId, day: Date): Promise<LeaveEntry | null> {
  const [entry] = await listLeaves({ from: day, to: day, personIds: [personId] });
  return entry ?? null;
}

/** Adds leave for anyone (informational). Refuses overlaps with the person's existing leave. */
export async function addLeave(input: {
  actorId: PersonId;
  personId: PersonId;
  start: Date;
  end: Date;
  type: LeaveType;
  note: string | null;
}): Promise<{ error?: string }> {
  if (input.end.getTime() < input.start.getTime()) {
    return { error: 'The last day can’t be before the first day.' };
  }
  const days = Math.round((input.end.getTime() - input.start.getTime()) / DAY_MS) + 1;
  if (days > MAX_LEAVE_DAYS) {
    return { error: `Add at most ${MAX_LEAVE_DAYS} days at a time.` };
  }
  if (input.type === 'half_day' && days > 1) {
    return { error: 'A half day is a single day: use the same first and last day.' };
  }
  if (!(await isActiveAppUser(input.personId))) {
    return { error: 'Choose someone who uses Project Hub.' };
  }
  const collection = await leaves();
  const clash = await collection.findOne(
    { personId: input.personId, startDate: { $lte: input.end }, endDate: { $gte: input.start } },
    { projection: { startDate: 1, endDate: 1 } },
  );
  if (clash) {
    return { error: 'They already have leave on some of these days. Remove it first, or pick other days.' };
  }
  const leave: LeaveDoc = {
    _id: new ObjectId(),
    personId: input.personId,
    startDate: input.start,
    endDate: input.end,
    type: input.type,
    ...(input.note ? { note: input.note } : {}),
    createdBy: input.actorId,
    createdAt: new Date(),
  };
  await collection.insertOne(leave);
  leaveUpdated('added', leave, input.actorId);
  return {};
}

/**
 * Removes a leave entry: allowed for the person on leave, whoever added it, or a Manager. The check is part of
 * the delete filter, so it holds even if the entry changes in between.
 */
export async function removeLeave(
  id: string,
  user: { id: PersonId; isManager: boolean },
): Promise<'removed' | 'not_found' | 'forbidden'> {
  if (!ObjectId.isValid(id)) {
    return 'not_found';
  }
  const _id = new ObjectId(id);
  const collection = await leaves();
  const removed = await collection.findOneAndDelete(
    user.isManager ? { _id } : { _id, $or: [{ personId: user.id }, { createdBy: user.id }] },
  );
  if (removed) {
    leaveUpdated('removed', removed, user.id);
    return 'removed';
  }
  return (await collection.countDocuments({ _id }, { limit: 1 })) > 0 ? 'forbidden' : 'not_found';
}
