import { NextResponse, type NextRequest } from 'next/server';
import { startSessionFromAuthx } from '@/lib/auth/session';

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
    const result = await startSessionFromAuthx(token);
    if (result === 'ok') {
      // 303 so the browser replaces the token URL; no-store and no-referrer keep the token out of caches and
      // out of the Referer header sent to the next page.
      const done = NextResponse.redirect(new URL('/', url.origin), 303);
      done.headers.set('Cache-Control', 'no-store');
      done.headers.set('Referrer-Policy', 'no-referrer');
      return done;
    }
    if (result === 'invalid_token') {
      return page(
        'Sign-in failed',
        "We couldn't confirm your AuthX sign-in",
        '<p style="color:#52525b">The sign-in token was expired or could not be verified. Try signing in again.</p><p><a href="/login" style="color:#3457c8">Sign in again</a></p>',
        401,
      );
    }
    return denied();
  }
  const loginUrl = process.env.AUTHX_LOGIN_URL;
  if (!loginUrl) {
    return new NextResponse('AUTHX_LOGIN_URL is not set.', { status: 500 });
  }
  const target = new URL(loginUrl);
  target.searchParams.set('redirect_uri', url.origin);
  target.searchParams.set('app', 'Project Hub');
  return NextResponse.redirect(target);
}

function denied(): NextResponse {
  return page(
    'No access',
    "You don't have access to Cadence",
    '<p style="color:#52525b">Your AuthX sign-in worked, but you have no access to Cadence, or your account is not active. Ask a Cadence admin to give you access.</p>',
    403,
  );
}

/** A small static page; body is trusted markup written in this file only. */
function page(title: string, heading: string, body: string, status: number): NextResponse {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title} · Cadence</title>
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f4f4f5">
<main style="max-width:24rem;background:#fff;border:1px solid #e4e4e7;border-radius:8px;padding:2rem">
<h1 style="font-size:1.25rem;margin:0 0 .5rem">${heading}</h1>
${body}
</main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
