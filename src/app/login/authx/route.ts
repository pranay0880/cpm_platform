import { NextResponse, type NextRequest } from 'next/server';
import { devSignInAs, startDevSession, startSessionFromAuthx } from '@/lib/auth/session';

/** Set when this browser starts a sign-in; lets it reuse the token AuthX hands back (see startSessionFromAuthx). */
const SIGN_IN_COOKIE = 'cadence_sign_in';
const SIGN_IN_COOKIE_SECONDS = 10 * 60;

/**
 * AuthX sign-in, the only way into the app. AuthX proves who the person is (their EmpId); their access and
 * role come from our own database (PMP.users), never from the token.
 * - No token: send the browser to the AuthX login page with ?redirect_uri=<this app's origin>.
 * - ?token=<JWT>: AuthX sends people back to /login after sign-in, which hands the token on to here.
 *   The token is verified and a session starts; the token is dropped from the URL.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = request.nextUrl;
  const token = url.searchParams.get('token');

  if (token) {
    const result = await startSessionFromAuthx(token, request.cookies.get(SIGN_IN_COOKIE)?.value === '1');
    if (result === 'ok') {
      // 303 so the browser replaces the token URL; no-store and no-referrer keep the token out of caches and
      // out of the Referer header sent to the next page.
      const done = NextResponse.redirect(new URL('/', url.origin), 303);
      done.headers.set('Cache-Control', 'no-store');
      done.headers.set('Referrer-Policy', 'no-referrer');
      done.cookies.delete(SIGN_IN_COOKIE);
      return done;
    }
    // Refused: show why on the branded sign-in page (/login?error=…), with the token gone from the URL.
    return refused(url.origin, result === 'invalid_token' ? 'sign_in_failed' : 'no_access');
  }
  if (devSignInAs() && !url.searchParams.has('authx')) {
    // Local development: skip AuthX (see devSignInAs). ?as=<EmpId> comes from the sign-in page's picker;
    // ?authx=1 uses AuthX after all.
    const result = await startDevSession(url.searchParams.get('as'));
    if (result !== 'ok') {
      return refused(url.origin, 'no_access');
    }
    const done = NextResponse.redirect(new URL('/', url.origin), 303);
    done.headers.set('Cache-Control', 'no-store');
    return done;
  }
  const loginUrl = process.env.AUTHX_LOGIN_URL;
  if (!loginUrl) {
    return new NextResponse('AUTHX_LOGIN_URL is not set.', { status: 500 });
  }
  const target = new URL(loginUrl);
  target.searchParams.set('redirect_uri', url.origin);
  target.searchParams.set('app', 'Project Hub');
  const start = NextResponse.redirect(target);
  // Lax: sent back to us on the top-level redirect from AuthX, never on cross-site requests from other pages.
  start.cookies.set(SIGN_IN_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    path: '/login',
    maxAge: SIGN_IN_COOKIE_SECONDS,
  });
  return start;
}

/** Back to /login with the reason; the login page explains it. 303, no-store and no-referrer, as for success. */
function refused(origin: string, reason: 'sign_in_failed' | 'no_access'): NextResponse {
  const response = NextResponse.redirect(new URL(`/login?error=${reason}`, origin), 303);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
