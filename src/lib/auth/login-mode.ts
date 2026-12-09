/**
 * How people sign in, from LOGIN_MODE in .env.local:
 * - "email" (default): our own sign-in page, email only, no password. Development use only: anyone who
 *   knows an email can sign in as that person, so it is refused in production unless
 *   ALLOW_EMAIL_ONLY_LOGIN=true is set on purpose.
 * - "authx": redirect to the AuthX login page (src/app/login/authx/route.ts).
 */
export type LoginMode = 'email' | 'authx';

export function loginMode(): LoginMode {
  return process.env.LOGIN_MODE === 'authx' ? 'authx' : 'email';
}

export function emailLoginAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_EMAIL_ONLY_LOGIN === 'true';
}
