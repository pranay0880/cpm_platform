import { connection } from 'next/server';
import { listActivePeople } from '@/lib/authx/directory';
import { ensureReminders } from '@/lib/services/notifications';

/**
 * Daily job (vercel.json → crons, about 9:00 IST): creates today's due-date and sprint reminders for
 * everyone and emails them, so people hear about due work without opening the app. Reminders are
 * created at most once per day per item, and each person is checked at most every 15 minutes, so
 * running it again, or the person opening the app first, sends nothing twice.
 */
export async function GET(): Promise<Response> {
  // Run on every request: without this the route would be prerendered (and run) once at build time.
  await connection();
  const now = new Date();
  const people = await listActivePeople();
  for (const person of people) {
    await ensureReminders({ id: person.id, role: person.role }, now);
  }
  return Response.json({ checked: people.length, at: now.toISOString() });
}
