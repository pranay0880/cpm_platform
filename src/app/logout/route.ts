import { NextResponse, type NextRequest } from 'next/server';
import { deleteCurrentSession } from '@/lib/auth/session';
import { SESSION_COOKIE_NAME } from '@/lib/auth/roles';

/** Cookies Cadence sets: the session, and the short-lived "sign-in started here" marker (path /login). */
const COOKIES: { name: string; path: string }[] = [
  { name: SESSION_COOKIE_NAME, path: '/' },
  { name: 'cadence_sign_in', path: '/login' },
];

/**
 * Sign out, as a full page POST (not a server action) so the browser applies Clear-Site-Data: it ends the
 * session in the database, then clears every cookie, local storage and cache for this site.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  // Only from Cadence's own pages: another site can't sign people out.
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  await deleteCurrentSession();

  const response = NextResponse.redirect(new URL('/login?signed_out=1', request.nextUrl.origin), 303);
  response.headers.set('Clear-Site-Data', '"cache", "cookies", "storage"');
  response.headers.set('Cache-Control', 'no-store');
  // Also expire the cookies directly, for browsers that ignore Clear-Site-Data.
  for (const cookie of COOKIES) {
    response.cookies.set(cookie.name, '', { path: cookie.path, maxAge: 0 });
  }
  return response;
}
