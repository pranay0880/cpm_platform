import 'server-only';

/**
 * Claims AuthX puts in its access token (Auth-Api loginpage.py, _build_auth_payload).
 * Only the fields this app reads are listed; the token carries more.
 */
export interface AuthxClaims {
  EmpId: string;
  exp: number;
  nbf?: number;
}

function decodeSegment(segment: string): unknown {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

/**
 * Why a token was refused, on the server log only. Never logs the token or claim values: just the check that
 * failed, the claim names, and how far off the times were.
 */
function refuse(reason: string, detail?: Record<string, unknown>): null {
  console.warn(`[authx] sign-in token refused: ${reason}`, detail ?? '');
  return null;
}

/**
 * Reads an AuthX access token and checks its format and exp/nbf.
 * The signature is NOT checked: AuthX does not share its signing key. Anyone who knows the token format can
 * write a token for any employee ID, so this is only acceptable while the app is internal. Access and roles
 * still come from our own database (`users`), so an unknown or inactive EmpId is refused there.
 * Returns null for anything invalid; never throws for a bad token.
 * `nowSeconds` is passed in so callers decide when the clock is read (cacheComponents).
 */
export function verifyAuthxToken(token: string, nowSeconds: number): AuthxClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return refuse('not a JWT', { parts: parts.length, length: token.length });
  }
  const [header, payload] = parts;
  try {
    const head = decodeSegment(header) as { alg?: string };
    if (head.alg !== 'HS256') {
      return refuse('unexpected algorithm', { alg: head.alg });
    }
    const claims = decodeSegment(payload) as Partial<AuthxClaims>;
    if (typeof claims.EmpId !== 'string' || !claims.EmpId || typeof claims.exp !== 'number') {
      return refuse('missing EmpId or exp', {
        claims: Object.keys(claims),
        EmpId: typeof claims.EmpId,
        exp: typeof claims.exp,
      });
    }
    if (claims.exp <= nowSeconds) {
      return refuse('expired', { secondsAgo: nowSeconds - claims.exp });
    }
    if (typeof claims.nbf === 'number' && claims.nbf > nowSeconds + 60) {
      return refuse('not valid yet', { secondsAhead: claims.nbf - nowSeconds });
    }
    return claims as AuthxClaims;
  } catch {
    return refuse('could not be decoded');
  }
}
