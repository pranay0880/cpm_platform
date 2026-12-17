import { NextResponse, type NextRequest } from 'next/server';

// Kept literal (not imported) — Proxy should not rely on shared app modules.
const SESSION_COOKIE_NAME = 'pmp_session';

/**
 * Optimistic gate only: no session cookie → send to /login.
 * The real check (session row + active user) happens in requireUser() on the server.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE_NAME)) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the login page, the scheduled job (checks CRON_SECRET when set), Next internals and static files.
  matcher: ['/((?!login|api/cron|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|ico)$).*)'],
};
