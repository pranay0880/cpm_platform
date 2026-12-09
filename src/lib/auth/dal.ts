import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { getSessionUser, type SessionUser } from '@/lib/auth/session';

/**
 * Data Access Layer entry point: every protected page/action calls this.
 * Reads the request cookie, so callers must render inside a <Suspense> boundary
 * (cacheComponents is enabled). Memoized per request, so the header and the page
 * share one session lookup.
 */
export const requireUser = cache(async (): Promise<SessionUser> => {
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }
  return user;
});
