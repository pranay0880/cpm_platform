import { createHash, timingSafeEqual } from 'node:crypto';
import { connection } from 'next/server';
import { listActivePeople } from '@/lib/authx/directory';
import { ensureReminders } from '@/lib/services/notifications';

/** SHA-256 both sides so they are the same length for timingSafeEqual, whatever was sent. */
function sameSecret(sent: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(sent), digest(expected));
}

/**
 * Who may run the job. Optional for now: with CRON_SECRET set, only requests carrying
 * `Authorization: Bearer <CRON_SECRET>` run it (Vercel Cron sends that automatically). Without it the job
 * is open to anyone, which is safe enough because repeat runs send nothing twice.
 */
function authorise(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return null;
  }
  const header = request.headers.get('authorization') ?? '';
  return sameSecret(header, `Bearer ${secret}`) ? null : Response.json({ error: 'Unauthorized' }, { status: 401 });
}

/**
 * Daily job (vercel.json → crons, about 9:00 IST): creates today's due-date and sprint reminders for
 * everyone and emails them, so people hear about due work without opening the app. Reminders are
 * created at most once per day per item, and each person is checked at most every 15 minutes, so
 * running it again, or the person opening the app first, sends nothing twice.
 */
export async function GET(request: Request): Promise<Response> {
  // Run on every request: without this the route would be prerendered (and run) once at build time.
  await connection();
  const refused = authorise(request);
  if (refused) {
    return refused;
  }
  const now = new Date();
  const people = await listActivePeople();
  for (const person of people) {
    await ensureReminders({ id: person.id, role: person.role }, now);
  }
  return Response.json({ checked: people.length, at: now.toISOString() });
}
