import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { io } from 'next/cache';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { SessionDoc } from '@/lib/db/types';
import { SESSION_COOKIE_NAME, SESSION_TTL_HOURS, type UserRole } from '@/lib/auth/roles';
import { verifyAuthxToken } from '@/lib/authx/token';
import { getActiveAppUser } from '@/lib/authx/directory';

/** The signed-in user. `id` is the AuthX EmpId. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string | null;
}

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_SECOND = 1000;
const TOKEN_BYTES = 32;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Starts a session for this person: a random token in an httpOnly cookie, its SHA-256 in `sessions`.
 * Both sign-in modes (email and AuthX) end here. Server actions / route handlers only.
 */
export async function createSession(empId: string, expiresAt?: Date): Promise<void> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const now = new Date();
  const expires = expiresAt ?? new Date(now.getTime() + SESSION_TTL_HOURS * MS_PER_HOUR);
  await (
    await getDb()
  )
    .collection<Omit<SessionDoc, '_id'>>(COLLECTIONS.sessions)
    .insertOne({ empId, tokenHash: hashToken(token), expiresAt: expires, createdAt: now });
  (await cookies()).set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

/**
 * AuthX mode: checks the token from the AuthX redirect, then starts a session that ends with the token.
 * Says why when it refuses.
 */
export async function startSessionFromAuthx(token: string): Promise<'ok' | 'invalid_token' | 'no_access'> {
  await io();
  const claims = verifyAuthxToken(token, Math.floor(Date.now() / MS_PER_SECOND));
  if (!claims) {
    return 'invalid_token';
  }
  if (!(await getActiveAppUser(claims.EmpId))) {
    return 'no_access';
  }
  await createSession(claims.EmpId, new Date(claims.exp * MS_PER_SECOND));
  return 'ok';
}

/**
 * Resolves the signed-in user from the session cookie, or null.
 * Re-reads the person every time, so losing access applies immediately.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  // Expiry uses the database clock ($$NOW): reading the time during render is an "unstable value".
  const session = await (
    await getDb()
  )
    .collection<SessionDoc>(COLLECTIONS.sessions)
    .findOne({ tokenHash: hashToken(token), $expr: { $gt: ['$expiresAt', '$$NOW'] } });
  if (!session) {
    return null;
  }
  const person = await getActiveAppUser(session.empId);
  if (!person) {
    return null;
  }
  return { id: person.id, name: person.name, email: person.email, role: person.role, avatar: person.avatar };
}

export async function deleteCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await (await getDb()).collection<SessionDoc>(COLLECTIONS.sessions).deleteOne({ tokenHash: hashToken(token) });
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}
