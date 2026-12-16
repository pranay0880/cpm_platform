import 'server-only';
import type { Filter } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { UserSettingsDoc } from '@/lib/db/types';
import type { UserRole } from '@/lib/auth/roles';
import { authxProjectCode, roleFromAccess } from '@/lib/authx/roles';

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

/** Only people AuthX lists as active and who have some Project Hub access can use this app. */
function appUserFilter(): Filter<AuthxUserDoc> {
  return {
    Active: { $ne: false },
    Access: { $regex: `^${escapeRegex(authxProjectCode())}-` },
    // `null` also matches a missing field.
    lastWorkingDate: { $in: ['', null] },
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

function toPerson(user: AuthxUserDoc, avatar: string | null): Person {
  return {
    id: user.EmpId,
    name: displayName(user),
    email: user.Email.toLowerCase(),
    // People who lost Project Hub access still show on old tickets, as employees.
    role: roleFromAccess(user.Access) ?? 'employee',
    jobTitle: user.JobTitle || null,
    team: user.team || user.SpaceName || null,
    managerName: user.managerName || null,
    avatar,
  };
}

async function withAvatars(users: AuthxUserDoc[]): Promise<Person[]> {
  const avatars = await avatarsFor(users.map((user) => user.EmpId));
  return users.map((user) => toPerson(user, avatars.get(user.EmpId) ?? null));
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

/** A signed-in user's record, only while they are active and have Project Hub access. */
export async function getActiveAppUser(empId: string): Promise<Person | null> {
  const user = await (
    await authxUsers()
  ).findOne({ EmpId: empId, ...appUserFilter() }, { projection: PERSON_PROJECTION });
  return user ? (await withAvatars([user]))[0] : null;
}

/** Sign-in lookup by email (case-insensitive), only for active users with Project Hub access. */
export async function findActiveAppUserByEmail(email: string): Promise<Person | null> {
  const pattern = new RegExp(`^${escapeRegex(email.trim())}$`, 'i');
  const user = await (
    await authxUsers()
  ).findOne({ Email: pattern, ...appUserFilter() }, { projection: PERSON_PROJECTION });
  return user ? (await withAvatars([user]))[0] : null;
}

/** Is this EmpId someone who may be assigned work (active, with Project Hub access)? */
export async function isActiveAppUser(empId: string): Promise<boolean> {
  return (await (await authxUsers()).countDocuments({ EmpId: empId, ...appUserFilter() }, { limit: 1 })) > 0;
}

/** Everyone who can use the app, by name. For assignee pickers. */
export async function listActivePeople(): Promise<Person[]> {
  const users = await (
    await authxUsers()
  )
    .find(appUserFilter(), { projection: PERSON_PROJECTION })
    .sort({ FullName: 1 })
    .toArray();
  return withAvatars(users);
}

/** Active app users whose name, email or EmpId contains `text` (case-insensitive). For search. */
export async function searchPeople(text: string, limit: number): Promise<Person[]> {
  const pattern = { $regex: escapeRegex(text), $options: 'i' };
  const users = await (
    await authxUsers()
  )
    .find(
      { $and: [appUserFilter(), { $or: [{ FullName: pattern }, { Email: pattern }, { EmpId: pattern }] }] },
      { projection: PERSON_PROJECTION },
    )
    .sort({ FullName: 1 })
    .limit(limit)
    .toArray();
  return withAvatars(users);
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
    .find({ EmpId: { $in: ids }, ...appUserFilter() }, { projection: { _id: 0, EmpId: 1 } })
    .toArray();
  return new Set(users.map((user) => user.EmpId));
}

