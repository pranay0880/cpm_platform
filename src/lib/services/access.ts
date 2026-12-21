import 'server-only';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import { inTransaction } from '@/lib/db/transaction';
import type { AccessDoc, AccessHistoryDoc, UserSettingsDoc } from '@/lib/db/types';
import type { AccessLevel } from '@/lib/auth/roles';
import type { SessionUser } from '@/lib/auth/session';
import { canManageAccess, canManageAdmins } from '@/lib/auth/permissions';
import { activeFilter, cadenceGrants, effectiveLevel, type AuthxUserDoc } from '@/lib/authx/directory';

/** Someone on the Access page: every active person in the AuthX list, with or without Cadence access. */
export interface AccessPerson {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  team: string | null;
  avatar: string | null;
  level: AccessLevel | null;
  /** Where their access comes from: set in Cadence, or their AuthX code (not changed in Cadence yet). */
  source: 'cadence' | 'authx' | null;
  updatedByName: string | null;
  updatedAt: Date | null;
}

export interface AccessHistoryRow {
  id: string;
  personName: string;
  from: AccessLevel | null;
  to: AccessLevel | null;
  byName: string;
  at: Date;
}

const PROJECTION = {
  _id: 0,
  EmpId: 1,
  FullName: 1,
  FirstName: 1,
  LastName: 1,
  Email: 1,
  Access: 1,
  JobTitle: 1,
  team: 1,
  SpaceName: 1,
} as const;

function nameOf(user: Pick<AuthxUserDoc, 'FullName' | 'FirstName' | 'LastName' | 'EmpId'>): string {
  return user.FullName?.trim() || `${user.FirstName ?? ''} ${user.LastName ?? ''}`.trim() || user.EmpId;
}

/** Every active person (AuthX), with their Cadence access, by name. */
export async function listAccessPeople(): Promise<AccessPerson[]> {
  const db = await getDb();
  const [users, docs, grants] = await Promise.all([
    db.collection<AuthxUserDoc>(COLLECTIONS.users).find(activeFilter(), { projection: PROJECTION }).toArray(),
    db.collection<AccessDoc>(COLLECTIONS.access).find({}).toArray(),
    cadenceGrants(),
  ]);
  const docById = new Map(docs.map((doc) => [doc._id, doc]));
  const settings = await db
    .collection<UserSettingsDoc>(COLLECTIONS.userSettings)
    .find({ _id: { $in: users.map((user) => user.EmpId) } }, { projection: { avatar: 1 } })
    .toArray();
  const avatarById = new Map(settings.map((row) => [row._id, row.avatar ?? null]));
  return users
    .map((user) => {
      const doc = docById.get(user.EmpId);
      const level = effectiveLevel(user, grants);
      return {
        id: user.EmpId,
        name: nameOf(user),
        email: user.Email?.toLowerCase() ?? '',
        jobTitle: user.JobTitle || null,
        team: user.team || user.SpaceName || null,
        avatar: avatarById.get(user.EmpId) ?? null,
        level,
        source: doc ? ('cadence' as const) : level ? ('authx' as const) : null,
        updatedByName: doc?.updatedByName ?? null,
        updatedAt: doc?.updatedAt ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The latest access changes, newest first. */
export async function listAccessHistory(limit: number): Promise<AccessHistoryRow[]> {
  const db = await getDb();
  const rows = await db
    .collection<AccessHistoryDoc>(COLLECTIONS.accessHistory)
    .find({})
    .sort({ at: -1 })
    .limit(limit)
    .toArray();
  const users = await db
    .collection<AuthxUserDoc>(COLLECTIONS.users)
    .find({ EmpId: { $in: [...new Set(rows.map((row) => row.empId))] } }, { projection: PROJECTION })
    .toArray();
  const nameById = new Map(users.map((user) => [user.EmpId, nameOf(user)]));
  return rows.map((row) => ({
    id: row._id.toHexString(),
    personName: nameById.get(row.empId) ?? row.empId,
    from: row.from,
    to: row.to,
    byName: row.byName,
    at: row.at,
  }));
}

export type SetAccessResult = { ok: true; changed: boolean } | { ok: false; error: string };

/**
 * Gives, changes or removes (level null) one person's Cadence access. Admins and Managers; only Admins touch Admin access. The change and its history
 * row are saved together. Refuses to leave Cadence without an Admin. Takes effect on the person's next request.
 */
export async function setAccess(
  actor: SessionUser,
  empId: string,
  level: AccessLevel | null,
): Promise<SetAccessResult> {
  if (!canManageAccess(actor)) {
    return { ok: false, error: 'Only an Admin or a Manager can change access.' };
  }
  const db = await getDb();
  const users = db.collection<AuthxUserDoc>(COLLECTIONS.users);
  const target = await users.findOne({ EmpId: empId, ...activeFilter() }, { projection: PROJECTION });
  if (!target) {
    return { ok: false, error: 'That person isn’t an active AuthX user.' };
  }
  const grants = await cadenceGrants();
  const current = effectiveLevel(target, grants);
  if (current === level) {
    return { ok: true, changed: false };
  }
  if ((current === 'admin' || level === 'admin') && !canManageAdmins(actor)) {
    return { ok: false, error: 'Only an Admin can give, change or remove Admin access.' };
  }

  if (current === 'admin' && level !== 'admin') {
    // Count the Admins who would remain.
    const active = await users.find(activeFilter(), { projection: { _id: 0, EmpId: 1, Access: 1 } }).toArray();
    const remaining = active.filter((user) => user.EmpId !== empId && effectiveLevel(user, grants) === 'admin');
    if (remaining.length === 0) {
      return {
        ok: false,
        error:
          empId === actor.id
            ? 'You’re the only Admin. Make someone else an Admin first.'
            : 'This is the only Admin. Make someone else an Admin first.',
      };
    }
  }

  const now = new Date();
  await inTransaction(async (session, tx) => {
    await tx.collection<AccessDoc>(COLLECTIONS.access).updateOne(
      { _id: empId },
      {
        $set: { level: level ?? 'none', updatedAt: now, updatedBy: actor.id, updatedByName: actor.name },
      },
      { upsert: true, session },
    );
    await tx
      .collection<AccessHistoryDoc>(COLLECTIONS.accessHistory)
      .insertOne(
        { _id: new ObjectId(), empId, from: current, to: level, by: actor.id, byName: actor.name, at: now },
        { session },
      );
  });
  return { ok: true, changed: true };
}
