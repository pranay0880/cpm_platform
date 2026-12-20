import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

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
 * Reads an AuthX access token and checks exp/nbf.
 * The HS256 signature is checked with AUTHX_JWT_SECRET (the AuthX API's signing key). In production a missing
 * secret refuses every token. In development, without the secret, the token is decoded but NOT verified, so
 * local sign-in works before the key is shared; never run like that where others can reach the app.
 * Only the EmpId (who) and the times are used: access and roles come from our own database.
 * Returns null for anything invalid; never throws for a bad token.
 * `nowSeconds` is passed in so callers decide when the clock is read (cacheComponents).
 */
export function verifyAuthxToken(token: string, nowSeconds: number): AuthxClaims | null {
  const secret = process.env.AUTHX_JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [header, payload, signature] = parts;
  try {
    const head = decodeSegment(header) as { alg?: string };
    if (head.alg !== 'HS256') {
      return null;
    }
    if (secret) {
      const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest();
      const given = Buffer.from(signature, 'base64url');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        return null;
      }
    }
    const claims = decodeSegment(payload) as Partial<AuthxClaims>;
    if (typeof claims.EmpId !== 'string' || !claims.EmpId || typeof claims.exp !== 'number') {
      return null;
    }
    if (claims.exp <= nowSeconds || (typeof claims.nbf === 'number' && claims.nbf > nowSeconds + 60)) {
      return null;
    }
    return claims as AuthxClaims;
  } catch {
    return null;
  }
}
