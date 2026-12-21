import 'server-only';
import type { Filter } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import { cache } from 'react';
import type { AccessDoc, UserSettingsDoc } from '@/lib/db/types';
import { roleOfLevel, type AccessLevel, type UserRole } from '@/lib/auth/roles';
import { authxProjectCode, levelFromAccess } from '@/lib/authx/roles';

/**
 * A user in AuthX's format, read from PMP.users (imported from AuthX_Prod.users). Field names and
 * types are AuthX's own; the app only reads them. People are identified everywhere in this app by `EmpId`.
 */
export interface AuthxUserDoc {
  EmpId: string;
  Id?: string;
  Uid?: string;
  FirstName: string;
  LastName: string;
  FullName: string;
  Email: string;
  Contact?: string;
  Role: 'User' | 'Admin' | string;
  Access: string[];
  Active?: boolean | null;
  JobTitle?: string;
  SpaceName?: string;
  team?: string;
  departmentId?: string;
  hierarchyLevel?: string;
  managerId?: string;
  managerName?: string;
  teamLeadId?: string;
  teamLeadName?: string;
  reportingToId?: string;
  reportingToName?: string;
  joiningDate?: string;
  lastWorkingDate?: string | null;
}

/** The person shape pages use. `id` is the AuthX EmpId. */
export interface Person {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** Cadence access level, or null when they have none (former users on old tickets). */
  level: AccessLevel | null;
  /** May manage access (the Access page). */
  isAdmin: boolean;
  jobTitle: string | null;
  team: string | null;
  managerName: string | null;
  avatar: string | null;
}

const PERSON_PROJECTION = {
  _id: 0,
  EmpId: 1,
  FullName: 1,
  FirstName: 1,
  LastName: 1,
  Email: 1,
  Access: 1,
  Active: 1,
  JobTitle: 1,
  team: 1,
  SpaceName: 1,
  managerName: 1,
  lastWorkingDate: 1,
} as const;

type Grants = Map<string, AccessDoc['level']>;

/** Access set in Cadence on the Access page, by EmpId. A small collection, read once per request. */
export const cadenceGrants = cache(async (): Promise<Grants> => {
  const docs = await (
    await getDb()
  )
    .collection<AccessDoc>(COLLECTIONS.access)
    .find({}, { projection: { level: 1 } })
    .toArray();
  return new Map(docs.map((doc) => [doc._id, doc.level]));
});

/** Someone's Cadence access: what an Admin set in Cadence, otherwise their AuthX AAP-SPM-* code. */
export function effectiveLevel(user: Pick<AuthxUserDoc, 'EmpId' | 'Access'>, grants: Grants): AccessLevel | null {
  const granted = grants.get(user.EmpId);
  if (granted !== undefined) {
    return granted === 'none' ? null : granted;
  }
  return levelFromAccess(user.Access);
}

/** Still employed, per AuthX. */
export function activeFilter(): Filter<AuthxUserDoc> {
  return {
    Active: { $ne: false },
    // `null` also matches a missing field.
    lastWorkingDate: { $in: ['', null] },
  };
}

/**
 * Candidates for app users: active, and with an AuthX Cadence code or access given in Cadence. Results still
 * go through `effectiveLevel`, which drops people whose access was removed in Cadence.
 */
function appUserFilter(grants: Grants): Filter<AuthxUserDoc> {
  const granted = [...grants].flatMap(([id, level]) => (level === 'none' ? [] : [id]));
  return {
    ...activeFilter(),
    $or: [{ Access: { $regex: `^${escapeRegex(authxProjectCode())}-` } }, { EmpId: { $in: granted } }],
  };
}

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** People are AuthX user documents copied into PMP.users (scripts/import-authx-users.mts). */
async function authxUsers() {
  return (await getDb()).collection<AuthxUserDoc>(COLLECTIONS.users);
}

function displayName(user: AuthxUserDoc): string {
  return user.FullName?.trim() || `${user.FirstName ?? ''} ${user.LastName ?? ''}`.trim() || user.EmpId;
}

async function avatarsFor(empIds: string[]): Promise<Map<string, string | null>> {
  if (empIds.length === 0) {
    return new Map();
  }
  const settings = await (
    await getDb()
  )
    .collection<UserSettingsDoc>(COLLECTIONS.userSettings)
    .find({ _id: { $in: empIds } })
    .toArray();
  return new Map(settings.map((row) => [row._id, row.avatar ?? null]));
}

function toPerson(user: AuthxUserDoc, avatar: string | null, level: AccessLevel | null): Person {
  return {
    id: user.EmpId,
    name: displayName(user),
    email: user.Email.toLowerCase(),
    // People who lost Cadence access still show on old tickets, as employees.
    role: level ? roleOfLevel(level) : 'employee',
    level,
    isAdmin: level === 'admin',
    jobTitle: user.JobTitle || null,
    team: user.team || user.SpaceName || null,
    managerName: user.managerName || null,
    avatar,
  };
}

async function withAvatars(users: AuthxUserDoc[]): Promise<Person[]> {
  const [avatars, grants] = await Promise.all([avatarsFor(users.map((user) => user.EmpId)), cadenceGrants()]);
  return users.map((user) => toPerson(user, avatars.get(user.EmpId) ?? null, effectiveLevel(user, grants)));
}

/** Only the people who really have Cadence access (drops access removed in Cadence). */
async function appUsersOnly(users: AuthxUserDoc[]): Promise<AuthxUserDoc[]> {
  const grants = await cadenceGrants();
  return users.filter((user) => effectiveLevel(user, grants) !== null);
}

/** People by EmpId, including former users, so old tickets still show names. */
export async function findPeople(empIds: Iterable<string | null | undefined>): Promise<Map<string, Person>> {
  const ids = [...new Set([...empIds].filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) {
    return new Map();
  }
  const users = await (await authxUsers()).find({ EmpId: { $in: ids } }, { projection: PERSON_PROJECTION }).toArray();
  return new Map((await withAvatars(users)).map((person) => [person.id, person]));
}

export async function getPerson(empId: string): Promise<Person | null> {
  return (await findPeople([empId])).get(empId) ?? null;
}

/** A signed-in user's record, only while they are active and have Cadence access. */
export async function getActiveAppUser(empId: string): Promise<Person | null> {
  const user = await (
    await authxUsers()
  ).findOne({ EmpId: empId, ...appUserFilter(await cadenceGrants()) }, { projection: PERSON_PROJECTION });
  const [person] = user ? await withAvatars(await appUsersOnly([user])) : [];
  return person ?? null;
}

/** Sign-in lookup by email (case-insensitive), only for active users with Cadence access. */
export async function findActiveAppUserByEmail(email: string): Promise<Person | null> {
  const pattern = new RegExp(`^${escapeRegex(email.trim())}$`, 'i');
  const user = await (
    await authxUsers()
  ).findOne({ Email: pattern, ...appUserFilter(await cadenceGrants()) }, { projection: PERSON_PROJECTION });
  const [person] = user ? await withAvatars(await appUsersOnly([user])) : [];
  return person ?? null;
}

/** Is this EmpId someone who may be assigned work (active, with Cadence access)? */
export async function isActiveAppUser(empId: string): Promise<boolean> {
  return (await getActiveAppUser(empId)) !== null;
}

/** Everyone who can use the app, by name. For assignee pickers. */
export async function listActivePeople(): Promise<Person[]> {
  const users = await (
    await authxUsers()
  )
    .find(appUserFilter(await cadenceGrants()), { projection: PERSON_PROJECTION })
    .sort({ FullName: 1 })
    .toArray();
  return withAvatars(await appUsersOnly(users));
}

/** Active app users whose name, email or EmpId contains `text` (case-insensitive). For search. */
export async function searchPeople(text: string, limit: number): Promise<Person[]> {
  const pattern = { $regex: escapeRegex(text), $options: 'i' };
  const users = await (
    await authxUsers()
  )
    .find(
      {
        $and: [
          appUserFilter(await cadenceGrants()),
          { $or: [{ FullName: pattern }, { Email: pattern }, { EmpId: pattern }] },
        ],
      },
      { projection: PERSON_PROJECTION },
    )
    .sort({ FullName: 1 })
    // A little extra, in case some had access removed in Cadence.
    .limit(limit * 2)
    .toArray();
  return withAvatars((await appUsersOnly(users)).slice(0, limit));
}

/** The given EmpIds that are active app users (others are skipped, e.g. for notifications). */
export async function activeAppUserIds(empIds: Iterable<string>): Promise<Set<string>> {
  const ids = [...new Set(empIds)];
  if (ids.length === 0) {
    return new Set();
  }
  const users = await (
    await authxUsers()
  )
    .find(
      { EmpId: { $in: ids }, ...appUserFilter(await cadenceGrants()) },
      { projection: { _id: 0, EmpId: 1, Access: 1 } },
    )
    .toArray();
  return new Set((await appUsersOnly(users)).map((user) => user.EmpId));
}
