import type { ReactNode } from 'react';
import Link from 'next/link';
import type { ActivityStatus, MonthlyProgress, ProfileActivity } from '@/lib/services/profile';
import { columnHeaderColor } from '@/components/board/column-colors';
import { formatDate, formatDateTime, formatTime } from '@/lib/format';
import { ProgressLineChart } from '@/components/reports/charts';
import { StatTile, type STAT_ICONS, type StatTone } from '@/components/reports/stat-tile';

export const pts = (value: number) => `${value} ${value === 1 ? 'pt' : 'pts'}`;
export const items = (value: number) => `${value} ${value === 1 ? 'item' : 'items'}`;

/** One KPI tile (StatTile): a label, a big number, and a smaller note beside it, with an optional icon. */
export function Stat({
  label,
  period,
  value,
  note,
  icon,
  tone,
}: {
  label: ReactNode;
  /** e.g. "30 days": a second, smaller line, so tiles keep the same height and their numbers line up. */
  period?: string;
  value: number | string;
  note?: string;
  icon?: keyof typeof STAT_ICONS;
  tone?: StatTone;
}) {
  const title = period ? (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate">{label}</span>
      <span className="truncate text-[11px] font-normal text-zinc-500">Last {period}</span>
    </span>
  ) : (
    label
  );
  return <StatTile label={title} value={value} unit={note} icon={icon} tone={tone} />;
}

/** Tiles for the last 30 days plus the line graph of points started and completed. */
/** `whose`: "your" on the dashboard, "Pranay Dasari’s" on a profile. */
export function ProgressSummary({ progress, whose }: { progress: MonthlyProgress; whose: string }) {
  const month = progress.month;
  const first = progress.days[0];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat
          label="Completed"
          period="30 days"
          value={month.completedItems}
          note={pts(month.completedPoints)}
          icon="check"
          tone="brand"
        />
        <Stat
          label="Started"
          period="30 days"
          value={month.startedItems}
          note={pts(month.startedPoints)}
          icon="play"
          tone="sky"
        />
        <Stat label="Completed" period="7 days" value={progress.lastWeekPoints} note="pts" icon="trend" tone="brand" />
        <Stat label="Comments" period="30 days" value={month.comments} icon="bubble" />
      </dl>
      <p className="mt-4 text-xs text-zinc-600">
        Running total of story points on {whose} tickets started and completed each day
        {first ? ` since ${first.label}` : ''}. A ticket counts as completed on the day it last moved to Done.
      </p>
      <div className="mt-2">
        <ProgressLineChart
          data={progress.days.map((day) => ({
            label: day.label,
            totalCompleted: day.totalCompleted,
            totalStarted: day.totalStarted,
            completedPoints: day.completedPoints,
            startedPoints: day.startedPoints,
          }))}
          summary={`Progress on ${whose} tickets over the last ${progress.days.length} days: ${items(
            month.completedItems,
          )} completed, ${pts(month.completedPoints)}; ${items(month.startedItems)} started.`}
        />
      </div>
    </div>
  );
}

type ActivityKind =
  'create' | 'status' | 'comment' | 'approve' | 'reject' | 'block' | 'sprint' | 'attach' | 'edit' | 'ship';

/** Icon and colour per kind of action (decorative: the sentence beside it says what happened). */
const KIND_STYLE: Record<ActivityKind, { chip: string; path: string }> = {
  create: { chip: 'bg-brand-100 text-brand-800', path: 'M8 3.5v9M3.5 8h9' },
  status: { chip: 'bg-sky-100 text-sky-800', path: 'M3 5.5h9l-2.5-2.5M13 10.5H4l2.5 2.5' },
  comment: { chip: 'bg-teal-100 text-teal-800', path: 'M3 4h10v6.5H7L4 13v-2.5H3z' },
  approve: { chip: 'bg-green-100 text-green-800', path: 'M3.5 8.5 6.5 11.5 12.5 4.5' },
  reject: { chip: 'bg-red-100 text-red-800', path: 'M4.5 4.5l7 7M11.5 4.5l-7 7' },
  block: { chip: 'bg-red-100 text-red-800', path: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.2 4.2l7.6 7.6' },
  sprint: { chip: 'bg-violet-100 text-violet-800', path: 'M4 13.5V2.5M4 3h7.5l-1.5 2.5L11.5 8H4' },
  attach: {
    chip: 'bg-zinc-100 text-zinc-700',
    path: 'M10.5 5 6 9.5a1.5 1.5 0 0 0 2.1 2.1l4.6-4.6a3 3 0 0 0-4.2-4.2L4 7.3a4.5 4.5 0 0 0 6.4 6.4L13 11',
  },
  edit: { chip: 'bg-amber-100 text-amber-800', path: 'M10 3.5l2.5 2.5L6 12.5H3.5V10z' },
  ship: {
    chip: 'bg-green-100 text-green-800',
    path: 'M8 2.5l1.7 3.4 3.8.6-2.7 2.6.6 3.8L8 11.1l-3.4 1.8.6-3.8-2.7-2.6 3.8-.6z',
  },
};

function kindOf(action: ProfileActivity['action']): ActivityKind {
  switch (action) {
    case 'task.created':
    case 'task.subtask_added':
    case 'project.created':
    case 'release.created':
    case 'sprint.created':
      return 'create';
    case 'task.status_changed':
      return 'status';
    case 'task.commented':
      return 'comment';
    case 'task.approved':
    case 'task.unblocked':
      return 'approve';
    case 'task.rejected':
      return 'reject';
    case 'task.blocked':
      return 'block';
    case 'task.sprint_changed':
    case 'sprint.started':
    case 'sprint.completed':
      return 'sprint';
    case 'task.attachment_added':
    case 'task.attachment_removed':
      return 'attach';
    case 'release.released':
    case 'project.completed':
      return 'ship';
    default:
      return 'edit';
  }
}

function StatusPill({ status }: { status: ActivityStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-black/5 ${columnHeaderColor(status.id, status.category)}`}
    >
      {status.name}
    </span>
  );
}

/** "Today", "Yesterday", or "Wed 16 Dec 2026". */
function dayHeading(day: string, now: Date | undefined, sample: Date): string {
  if (now) {
    if (day === formatDate(now)) return 'Today';
    if (day === formatDate(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return 'Yesterday';
  }
  return `${weekday.format(sample)} ${day}`;
}

const weekday = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  timeZone: process.env.APP_TIME_ZONE ?? 'Asia/Kolkata',
});

/**
 * Activity as a timeline, grouped by day (newest first): an icon per kind of action on a connecting line, the
 * sentence with its link, and status changes as two board-coloured pills. Optional link to older entries.
 */
export function ActivityLog({
  activity,
  more,
  now,
}: {
  activity: ProfileActivity[];
  /** Shown under the list, e.g. "Show older activity". */
  more?: { href: string; label: string } | null;
  /** When given, the latest days read "Today" and "Yesterday". */
  now?: Date;
}) {
  if (activity.length === 0) {
    return <p className="px-5 py-6 text-sm text-zinc-700">No activity yet.</p>;
  }
  const days: { day: string; entries: ProfileActivity[] }[] = [];
  for (const entry of activity) {
    const day = formatDate(entry.at);
    const last = days[days.length - 1];
    if (last?.day === day) {
      last.entries.push(entry);
    } else {
      days.push({ day, entries: [entry] });
    }
  }
  return (
    <>
      {days.map(({ day, entries }) => (
        <section key={day} aria-label={day}>
          <h3 className="sticky top-0 z-10 flex items-center gap-2 bg-white/95 px-5 py-2 text-xs font-semibold text-zinc-700 backdrop-blur">
            {dayHeading(day, now, entries[0]!.at)}
            <span className="rounded-full bg-zinc-100 px-1.5 text-[11px] font-medium text-zinc-600">
              {entries.length}
            </span>
            <span aria-hidden="true" className="h-px flex-1 bg-zinc-200" />
          </h3>
          <ol className="px-5 pb-2">
            {entries.map((entry, index) => {
              const style = KIND_STYLE[kindOf(entry.action)];
              const lastInDay = index === entries.length - 1;
              return (
                <li key={entry.id} className="relative flex gap-3 pb-3 text-sm">
                  {!lastInDay && (
                    <span aria-hidden="true" className="absolute top-7 bottom-0 left-[13px] w-px bg-zinc-200" />
                  )}
                  <span
                    aria-hidden="true"
                    className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${style.chip}`}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={style.path} />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1 rounded-lg px-2 py-1 -mx-2 hover:bg-zinc-50">
                    <div className="flex items-baseline gap-2">
                      <p className="min-w-0 flex-1 text-zinc-800">
                        {entry.verb}{' '}
                        {entry.target.href ? (
                          <Link href={entry.target.href} className="font-medium text-brand-800 hover:underline">
                            {entry.target.label}
                          </Link>
                        ) : (
                          <span className="text-zinc-600">{entry.target.label}</span>
                        )}
                      </p>
                      <time
                        dateTime={entry.at.toISOString()}
                        title={formatDateTime(entry.at)}
                        className="shrink-0 text-xs tabular-nums text-zinc-500"
                      >
                        {formatTime(entry.at)}
                      </time>
                    </div>
                    {entry.statusChange ? (
                      <p className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusPill status={entry.statusChange.from} />
                        <span aria-hidden="true" className="text-zinc-400">
                          →
                        </span>
                        <span className="sr-only">to</span>
                        <StatusPill status={entry.statusChange.to} />
                      </p>
                    ) : (
                      entry.detail && <p className="mt-0.5 break-words text-xs text-zinc-600">{entry.detail}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {more && (
        <p className="border-t border-zinc-100 px-5 py-2.5 text-sm">
          <Link href={more.href} scroll={false} className="font-medium text-brand-800 hover:underline">
            {more.label} →
          </Link>
        </p>
      )}
    </>
  );
}
