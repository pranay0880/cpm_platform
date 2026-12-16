'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import {
  countUnread,
  ensureReminders,
  listNotifications,
  markRead,
  type NotificationView,
} from '@/lib/services/notifications';

const PANEL_LIMIT = 15;

/** Unread count for the bell; polled while the tab is visible. Creates any reminders due today first. */
export async function getUnreadCount(): Promise<number> {
  const user = await requireUser();
  await ensureReminders(user, new Date());
  return countUnread(user.id);
}

/** The newest notifications for the bell's panel. */
export async function getRecentNotifications(): Promise<NotificationView[]> {
  const user = await requireUser();
  return listNotifications(user.id, PANEL_LIMIT);
}

export async function markNotificationRead(id: string): Promise<void> {
  const user = await requireUser();
  await markRead(user.id, typeof id === 'string' ? id : '');
}

export async function markAllNotificationsRead(): Promise<void> {
  const user = await requireUser();
  await markRead(user.id);
  refresh();
}
