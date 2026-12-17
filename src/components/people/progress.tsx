import type { ReactNode } from 'react';
import Link from 'next/link';
import type { MonthlyProgress, ProfileActivity } from '@/lib/services/profile';
import { formatDate, formatDateTime, formatTime } from '@/lib/format';
import { ProgressLineChart } from '@/components/reports/charts';
import { StatTile, type STAT_ICONS, type StatTone } from '@/components/reports/stat-tile';

export const pts = (value: number) => `${value} ${value === 1 ? 'pt' : 'pts'}`;
export const items = (value: number) => `${value} ${value === 1 ? 'item' : 'items'}`;

/** One KPI tile (StatTile): a label, a big number, and a smaller note beside it, with an optional icon. */
export function Stat({
  label,
  value,
  note,
  icon,
  tone,
}: {
  label: ReactNode;
  value: number | string;
  note?: string;
  icon?: keyof typeof STAT_ICONS;
  tone?: StatTone;
}) {
  return <StatTile label={label} value={value} unit={note} icon={icon} tone={tone} />;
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
          label="Completed (30 days)"
          value={month.completedItems}
          note={pts(month.completedPoints)}
          icon="check"
          tone="brand"
        />
        <Stat
          label="Started (30 days)"
          value={month.startedItems}
          note={pts(month.startedPoints)}
          icon="play"
          tone="sky"
        />
        <Stat label="Completed (7 days)" value={progress.lastWeekPoints} note="pts" icon="trend" tone="brand" />
        <Stat label="Comments (30 days)" value={month.comments} icon="bubble" />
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

/** Activity grouped by day, newest first, with an optional link to older entries. */
export function ActivityLog({
  activity,
  more,
}: {
  activity: ProfileActivity[];
  /** Shown under the list, e.g. "Show older activity". */
  more?: { href: string; label: string } | null;
}) {
  if (activity.length === 0) {
    return <p className="px-4 py-6 text-sm text-zinc-700">No activity yet.</p>;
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
          <h3 className="sticky top-0 border-y border-zinc-200 bg-zinc-50 px-4 py-1.5 text-xs font-semibold text-zinc-700">
            {day}
          </h3>
          <ol className="divide-y divide-zinc-200">
            {entries.map((entry) => (
              <li key={entry.id} className="flex gap-3 px-4 py-2.5 text-sm">
                <time
                  dateTime={entry.at.toISOString()}
                  title={formatDateTime(entry.at)}
                  className="w-11 shrink-0 pt-px text-xs tabular-nums text-zinc-600"
                >
                  {formatTime(entry.at)}
                </time>
                <div className="min-w-0">
                  <p className="text-zinc-800">
                    {entry.verb}{' '}
                    {entry.target.href ? (
                      <Link href={entry.target.href} className="text-brand-800 hover:underline">
                        {entry.target.label}
                      </Link>
                    ) : (
                      <span className="text-zinc-600">{entry.target.label}</span>
                    )}
                  </p>
                  {entry.detail && <p className="mt-0.5 break-words text-xs text-zinc-600">{entry.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {more && (
        <p className="border-t border-zinc-200 px-4 py-2.5 text-sm">
          <Link href={more.href} scroll={false} className="font-medium text-brand-800 hover:underline">
            {more.label}
          </Link>
        </p>
      )}
    </>
  );
}
