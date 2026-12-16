import 'server-only';
import { headers } from 'next/headers';

/**
 * Absolute app address for links in Teams posts and emails: APP_URL, else Vercel's production domain,
 * else this request's host (local development). Null outside a request when neither is set.
 */
export async function appUrl(): Promise<string | null> {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  try {
    const list = await headers();
    const host = list.get('x-forwarded-host') ?? list.get('host');
    if (host) {
      return `${list.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')}://${host}`;
    }
  } catch {
    // Outside a request.
  }
  return null;
}
