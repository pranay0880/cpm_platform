'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { setEmailNotificationsOn } from '@/lib/services/notification-email';

/** People change only their own email setting. Returns an error message, or null. */
export async function setMyEmailNotifications(on: boolean): Promise<string | null> {
  const user = await requireUser();
  try {
    await setEmailNotificationsOn(user.id, on);
  } catch (cause) {
    console.error('setMyEmailNotifications failed', cause);
    return 'Couldn’t save. Please try again.';
  }
  refresh();
  return null;
}
