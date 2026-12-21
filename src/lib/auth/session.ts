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
  /** May manage Cadence access (the Access page). Admins also have every Manager right. */
  isAdmin: boolean;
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

let usedTokenIndexReady = false;

/**
 * Records an AuthX token as used; false if it was used before. AuthX puts the token in the URL, so it can end
 * up in browser history, logs or a pasted link: this makes each token start one session only. Only its
 * SHA-256 is stored, and MongoDB drops the record once the token has expired.
 */
async function claimAuthxToken(token: string, empId: string, expiresAt: Date): Promise<boolean> {
  const used = (await getDb()).collection<{ _id: string; empId: string; expiresAt: Date }>(COLLECTIONS.authxUsedTokens);
  if (!usedTokenIndexReady) {
    await used.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    usedTokenIndexReady = true;
  }
  try {
    await used.insertOne({ _id: hashToken(token), empId, expiresAt });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return false;
    }
    throw error;
  }
}

/**
 * Local development only: the EmpId in DEV_SIGN_IN_AS, so 'npm run dev' skips AuthX. Null under next build/start
 * and on Vercel, whatever the variable says.
 */
export function devSignInAs(): string | null {
  if (process.env.NODE_ENV !== 'development' || process.env.VERCEL) {
    return null;
  }
  return process.env.DEV_SIGN_IN_AS?.trim() || null;
}

/**
 * Local development only: signs in as the EmpId picked on the sign-in page, or DEV_SIGN_IN_AS. The person still
 * needs Cadence access.
 */
export async function startDevSession(pick?: string | null): Promise<'ok' | 'no_access'> {
  const fallback = devSignInAs();
  const empId = fallback ? pick?.trim() || fallback : null;
  if (!empId || !(await getActiveAppUser(empId))) {
    return 'no_access';
  }
  await createSession(empId);
  return 'ok';
}

/**
 * AuthX mode: checks the token from the AuthX redirect, then starts a session that ends with the token.
 * Says why when it refuses.
 */
export async function startSessionFromAuthx(
  token: string,
  /** This browser just pressed Sign in in Cadence (the short-lived sign-in cookie is present). */
  startedHere: boolean,
): Promise<'ok' | 'invalid_token' | 'no_access'> {
  await io();
  const claims = verifyAuthxToken(token, Math.floor(Date.now() / MS_PER_SECOND));
  if (!claims) {
    return 'invalid_token';
  }
  if (!(await getActiveAppUser(claims.EmpId))) {
    return 'no_access';
  }
  // AuthX hands back the same token for its whole session, so signing in again (after signing out, or after a
  // lost cookie) brings a token Cadence has seen. A first use is always fine; a reuse only when this browser
  // started the sign-in itself, so a token pasted from history, a log or a shared link still can't start a session.
  const firstUse = await claimAuthxToken(token, claims.EmpId, new Date(claims.exp * MS_PER_SECOND));
  if (!firstUse && !startedHere) {
    console.warn('[authx] sign-in token refused: already used, and sign-in was not started from this browser');
    return 'invalid_token';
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
  return {
    id: person.id,
    name: person.name,
    email: person.email,
    role: person.role,
    isAdmin: person.isAdmin,
    avatar: person.avatar,
  };
}

export async function deleteCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await (await getDb()).collection<SessionDoc>(COLLECTIONS.sessions).deleteOne({ tokenHash: hashToken(token) });
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}
