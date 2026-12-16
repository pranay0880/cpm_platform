import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { listNotifications } from '@/lib/services/notifications';
import { NotificationContent } from '@/components/notifications/notification-content';
import { markAllNotificationsRead } from './actions';

/** Older notifications than this are not listed (read ones are deleted after 90 days anyway). */
const PAGE_LIMIT = 100;

export const metadata: Metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading notifications…</p>}>
        <NotificationList />
      </Suspense>
    </main>
  );
}

async function NotificationList() {
  const user = await requireUser();
  const items = await listNotifications(user.id, PAGE_LIMIT);
  const unread = items.filter((item) => item.unread).length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Notifications</h1>
          <p className="mt-0.5 text-sm text-zinc-600">{unread === 0 ? 'You’re all caught up.' : `${unread} unread`}</p>
        </div>
        {unread > 0 && (
          <form action={markAllNotificationsRead}>
            <button
              type="submit"
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Mark all as read
            </button>
          </form>
        )}
      </div>

      {items.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-700">
          No notifications yet. You’ll hear here when someone mentions you, comments on your tickets, or changes them.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-zinc-200 rounded-md border border-zinc-200">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className={`flex items-start gap-3 px-4 py-3 hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none ${
                  item.unread ? 'bg-brand-50/60' : ''
                }`}
              >
                <NotificationContent item={item} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
