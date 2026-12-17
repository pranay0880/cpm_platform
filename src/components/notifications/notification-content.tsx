import type { ReactNode } from 'react';
import type { NotificationType } from '@/lib/db/types';
import type { NotificationView } from '@/lib/services/notifications';
import { Avatar } from '@/components/people/avatar';

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const GLYPHS = {
  at: (
    <>
      <circle cx="8" cy="8" r="2.4" {...stroke} />
      <path d="M10.4 8v1a1.6 1.6 0 0 0 3.2 0V8a5.6 5.6 0 1 0-2.3 4.5" {...stroke} />
    </>
  ),
  bubble: <path d="M3 3.5h10v7H7.5L4.5 13v-2.5H3z" {...stroke} />,
  person: <path d="M8 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3.5 13.5a4.5 4.5 0 0 1 9 0" {...stroke} />,
  personMinus: <path d="M7 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM2.5 13.5a4.5 4.5 0 0 1 8 -2.8M11 11h4" {...stroke} />,
  arrow: <path d="M3 8h9.5M9.5 4.5 13 8l-3.5 3.5" {...stroke} />,
  check: <path d="M3.5 8.5 6.5 11.5 12.5 5" {...stroke} />,
  cross: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" {...stroke} />,
  flag: <path d="M4 14V2.5h7.5L10 5.5l1.5 3H4" {...stroke} />,
  cards: <path d="M2.5 4.5 7 3.3l2.4 9-4.5 1.2zM9.5 3.2l4 1.1-2.4 9" {...stroke} />,
  clock: (
    <>
      <circle cx="8" cy="8" r="5.6" {...stroke} />
      <path d="M8 5v3l2 1.5" {...stroke} />
    </>
  ),
} satisfies Record<string, ReactNode>;

/** Badge icon, colour and spoken name for each kind of notification. */
const KIND: Record<NotificationType, { glyph: ReactNode; color: string; label: string }> = {
  mention: { glyph: GLYPHS.at, color: 'bg-brand-700', label: 'Mention' },
  commented: { glyph: GLYPHS.bubble, color: 'bg-sky-600', label: 'Comment' },
  assigned: { glyph: GLYPHS.person, color: 'bg-emerald-600', label: 'Assigned' },
  unassigned: { glyph: GLYPHS.personMinus, color: 'bg-zinc-500', label: 'Unassigned' },
  status_changed: { glyph: GLYPHS.arrow, color: 'bg-violet-600', label: 'Status changed' },
  approval_needed: { glyph: GLYPHS.check, color: 'bg-amber-600', label: 'Approval needed' },
  approved: { glyph: GLYPHS.check, color: 'bg-green-600', label: 'Approved' },
  rejected: { glyph: GLYPHS.cross, color: 'bg-red-600', label: 'Rejected' },
  ready_to_close: { glyph: GLYPHS.check, color: 'bg-green-600', label: 'Ready to close' },
  sprint_started: { glyph: GLYPHS.flag, color: 'bg-indigo-600', label: 'Sprint started' },
  sprint_completed: { glyph: GLYPHS.flag, color: 'bg-indigo-600', label: 'Sprint completed' },
  due_soon: { glyph: GLYPHS.clock, color: 'bg-amber-600', label: 'Due soon' },
  overdue: { glyph: GLYPHS.clock, color: 'bg-red-600', label: 'Overdue' },
  sprint_ending: { glyph: GLYPHS.flag, color: 'bg-amber-600', label: 'Sprint ends today' },
  sprint_overdue: { glyph: GLYPHS.flag, color: 'bg-red-600', label: 'Sprint overdue' },
  poker_started: { glyph: GLYPHS.cards, color: 'bg-brand-700', label: 'Planning poker' },
  due_during_leave: { glyph: GLYPHS.clock, color: 'bg-amber-600', label: 'Due during leave' },
};

/**
 * One notification: avatar with a badge for the kind of event, then name and time, the ticket,
 * an optional short note ("→ Done") and the quoted comment. Used by the bell and the notifications page.
 * `timeLabel` replaces the full date (the bell shows "5m"); the full date stays as a tooltip.
 */
export function NotificationContent({ item, timeLabel }: { item: NotificationView; timeLabel?: string }) {
  const kind = KIND[item.type] ?? KIND.commented;
  const badge = (
    <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true">
      {kind.glyph}
    </svg>
  );

  return (
    <>
      <span className="relative shrink-0">
        {item.actor ? (
          <>
            <Avatar userId={item.actor.id} name={item.actor.name} avatar={item.actor.avatar} size="md" />
            <span
              aria-hidden="true"
              className={`absolute -right-1 -bottom-1 flex size-[18px] items-center justify-center rounded-full text-white ring-2 ring-white ${kind.color}`}
            >
              {badge}
            </span>
          </>
        ) : (
          // Reminders have no person: the kind's icon is the picture.
          <span
            aria-hidden="true"
            className={`flex size-9 items-center justify-center rounded-full text-white ${kind.color}`}
          >
            <svg width="18" height="18" viewBox="0 0 16 16">
              {kind.glyph}
            </svg>
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-900">
            <span className="sr-only">{kind.label}: </span>
            {item.actor?.name ?? 'Reminder'}
          </span>
          <time dateTime={item.at} title={item.when} className="shrink-0 text-xs whitespace-nowrap text-zinc-600">
            {timeLabel ?? item.when}
          </time>
          {item.unread && (
            <span className="size-2 shrink-0 self-center rounded-full bg-brand-700">
              <span className="sr-only">Unread</span>
            </span>
          )}
        </span>
        {item.subject && <span className="line-clamp-2 text-sm font-medium text-brand-800">{item.subject}</span>}
        {item.note && <span className="block text-xs font-medium text-zinc-700">{item.note}</span>}
        {item.excerpt && <span className="mt-0.5 line-clamp-3 text-sm text-zinc-600">“{item.excerpt}”</span>}
      </span>
    </>
  );
}
