'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getRecentNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/app/(app)/notifications/actions';
import type { NotificationView } from '@/lib/services/notifications';
import { NotificationContent } from './notification-content';
import { NOTIFICATIONS_EVENT } from '@/components/projects/live-refresh';

/** How often the unread count is checked while the tab is visible. */
const POLL_MS = 45_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const shortDate = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' });
const shortDateWithYear = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/** "now", "5m", "2h", "Yesterday", "14 Dec", or "14 Dec 2025" for other years. */
function relativeTime(iso: string, now: Date): string {
  const then = new Date(iso);
  const ago = now.getTime() - then.getTime();
  if (ago < MINUTE) {
    return 'now';
  }
  if (ago < HOUR) {
    return `${Math.floor(ago / MINUTE)}m`;
  }
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (then.getTime() >= startOfToday) {
    return `${Math.floor(ago / HOUR)}h`;
  }
  if (then.getTime() >= startOfToday - DAY) {
    return 'Yesterday';
  }
  return then.getFullYear() === now.getFullYear() ? shortDate.format(then) : shortDateWithYear.format(then);
}

/** Bell in the header: unread count, and a panel with the newest notifications. */
export function NotificationBell({ initialCount }: { initialCount: number }) {
  const [count, setCount] = useState(initialCount);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** When the list was loaded: relative times are measured from it. */
  const [loadedAt, setLoadedAt] = useState(() => new Date(0));
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // The count last shown, so a check can tell when new notifications arrived.
  const shown = useRef(initialCount);
  useEffect(() => {
    shown.current = count;
  }, [count]);

  // Keep the count fresh: every POLL_MS while visible, and as soon as the tab is shown again.
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      try {
        const next = await getUnreadCount();
        if (!stopped) {
          if (next > shown.current) {
            // Something happened to your work: an open board or backlog reloads now, not at its next check.
            window.dispatchEvent(new Event(NOTIFICATIONS_EVENT));
          }
          setCount(next);
        }
      } catch {
        // Offline or signed out: try again next time.
      }
    };
    // Once straight away (this also creates today's reminders), then every POLL_MS.
    void check();
    const timer = setInterval(check, POLL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onMouseDown = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  async function load() {
    setFailed(false);
    try {
      const [list, unread] = await Promise.all([getRecentNotifications(), getUnreadCount()]);
      setItems(list);
      setCount(unread);
      setLoadedAt(new Date());
    } catch {
      setFailed(true);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void load();
    }
  }

  function openItem(item: NotificationView) {
    setOpen(false);
    if (item.unread) {
      setItems((list) => list?.map((entry) => (entry.id === item.id ? { ...entry, unread: false } : entry)) ?? null);
      setCount((value) => Math.max(0, value - 1));
      void markNotificationRead(item.id).catch(() => {});
    }
  }

  async function readAll() {
    setItems((list) => list?.map((entry) => ({ ...entry, unread: false })) ?? null);
    setCount(0);
    try {
      await markAllNotificationsRead();
    } catch {
      void load();
    }
  }

  const badge = count > 99 ? '99+' : String(count);

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
        onClick={toggle}
        className="relative flex size-9 items-center justify-center rounded-full bg-white text-zinc-700 shadow-card hover:text-brand-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
      >
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M4 6.5a4 4 0 0 1 8 0v2.8l1.2 2.2H2.8L4 9.3zM6.5 13.5a1.6 1.6 0 0 0 3 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 min-w-[1.125rem] rounded-full bg-red-600 px-1 text-center text-[10px] leading-[1.125rem] font-semibold text-white ring-2 ring-white"
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="Notifications"
          className="absolute right-0 z-30 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-pop"
        >
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-zinc-900">Notifications</h2>
            {count > 0 && (
              <button
                type="button"
                onClick={readAll}
                className="rounded text-xs font-medium text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Mark all as read
              </button>
            )}
          </div>

          <div className="max-h-[28rem] overflow-y-auto">
            {failed ? (
              <p role="alert" className="px-4 py-6 text-sm text-red-800">
                Couldn’t load notifications.{' '}
                <button type="button" onClick={() => void load()} className="font-medium underline">
                  Try again
                </button>
              </p>
            ) : items === null ? (
              <p className="px-4 py-6 text-sm text-zinc-600">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-zinc-600">You’re all caught up.</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => openItem(item)}
                      className={`flex items-start gap-3 px-4 py-3 hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none ${
                        item.unread ? 'bg-brand-50/60' : ''
                      }`}
                    >
                      <NotificationContent item={item} timeLabel={relativeTime(item.at, loadedAt)} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-zinc-200 px-4 py-2.5 text-center text-sm font-medium text-brand-800 hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
