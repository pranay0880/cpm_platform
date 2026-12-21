import { NextResponse, type NextRequest } from 'next/server';

// Kept literal (not imported) — Proxy should not rely on shared app modules.
const SESSION_COOKIE_NAME = 'pmp_session';

/**
 * Optimistic gate only: no session cookie → send to /login.
 * The real check (session row + active user) happens in requireUser() on the server.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === '/login') {
    // AuthX sends people back to /login?token=…. Hand the token to the AuthX route with one real HTTP redirect,
    // before the page renders: a redirect from inside the streamed login page reaches the browser as a
    // client-side redirect that can fire twice, and the second request finds the one-time token already used.
    const token = searchParams.get('token');
    if (!token) {
      // Local development with DEV_SIGN_IN_AS: go straight to sign-in (it skips AuthX), unless the page is
      // showing an error or "signed out". Never under next build/start or on Vercel.
      const devSignIn =
        process.env.NODE_ENV === 'development' && !process.env.VERCEL && Boolean(process.env.DEV_SIGN_IN_AS?.trim());
      if (devSignIn && !searchParams.has('error') && !searchParams.has('signed_out')) {
        return NextResponse.redirect(new URL('/login/authx', request.url));
      }
      return NextResponse.next();
    }
    const target = new URL('/login/authx', request.url);
    target.searchParams.set('token', token);
    const response = NextResponse.redirect(target, 303);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  }
  if (!request.cookies.has(SESSION_COOKIE_NAME)) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  // /login (only to forward an AuthX token), and everything except the login pages, the scheduled job (checks CRON_SECRET when set), Next internals and static files.
  matcher: ['/login', '/((?!login|api/cron|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|ico)$).*)'],
};
