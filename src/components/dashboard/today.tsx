import Link from 'next/link';
import { io } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { DONE_WINDOW_DAYS, getTodaySummary, TODAY_BUCKETS, type TodayBucket } from '@/lib/services/today';
import { SemiDonut } from '@/components/dashboard/semi-donut';
import { SprintHealthBadge } from '@/components/reports/stat-tile';

/**
 * The board's column colours (components/board/column-colors.ts): a light fill one step darker than the header, outlined in the column's strong colour,, via the same Tailwind variables so the chart always
 * matches the board. Overdue uses the board's Blocked red. Every segment is also named with its count in the legend,
 * so no reading depends on telling two colours apart.
 */
const BUCKET_STYLE: Record<TodayBucket, { label: string; color: string; stroke: string }> = {
  overdue: { label: 'Overdue', color: 'var(--color-red-200)', stroke: 'var(--color-red-600)' },
  todo: { label: 'To do', color: 'var(--color-zinc-200)', stroke: 'var(--color-zinc-400)' },
  ready: { label: 'Ready', color: 'var(--color-violet-200)', stroke: 'var(--color-violet-500)' },
  in_progress: { label: 'In progress', color: 'var(--color-yellow-200)', stroke: 'var(--color-yellow-400)' },
  in_review: { label: 'In review', color: 'var(--color-orange-200)', stroke: 'var(--color-orange-500)' },
  done: { label: 'Done', color: 'var(--color-green-200)', stroke: 'var(--color-green-600)' },
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The dashboard's first card: a greeting, the user's open tickets by status, their sprint and their credits. */
export async function TodayCard() {
  const user = await requireUser();
  await io();
  const today = await getTodaySummary(user.id, new Date());
  const { buckets } = today;

  return (
    <div className="px-5 pb-5">
      <p className="text-lg font-semibold text-zinc-900">
        {today.greeting}, {firstName(user.name)}
        <span className="ml-2 text-sm font-normal text-zinc-600">· {today.dateLabel}</span>
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-zinc-700">
        <span>
          <span className="font-semibold text-red-700">{buckets.overdue}</span> overdue
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <span className="font-semibold text-amber-800">{today.dueToday}</span> due today
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <span className="font-semibold text-sky-800">{buckets.in_progress}</span> in progress
        </span>
      </p>

      <div className="mt-4">
        {today.openTotal === 0 && buckets.done === 0 ? (
          <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-900">
            Nothing open is assigned to you. Pick something up from the backlog, or enjoy the calm.
          </p>
        ) : (
          <>
            <SemiDonut
              totalLabel={`${today.openTotal} open · ${buckets.done} done`}
              summary={`Your tickets: ${TODAY_BUCKETS.map(
                (bucket) => `${buckets[bucket]} ${BUCKET_STYLE[bucket].label.toLowerCase()}`,
              ).join(', ')}. Done counts tickets completed in the last ${DONE_WINDOW_DAYS} days.`}
              segments={TODAY_BUCKETS.map((bucket) => ({
                key: bucket,
                label: BUCKET_STYLE[bucket].label,
                value: buckets[bucket],
                color: BUCKET_STYLE[bucket].color,
                stroke: BUCKET_STYLE[bucket].stroke,
              }))}
            />
            <p className="mt-2 text-center text-xs text-zinc-600">
              Done counts tickets completed in the last {DONE_WINDOW_DAYS} days.
            </p>
          </>
        )}
      </div>

      <div className="mt-4 space-y-2 border-t border-zinc-100 pt-4 text-sm">
        {today.sprint ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Link href={today.sprint.href} className="font-semibold text-brand-800 hover:underline">
              {today.sprint.name}
            </Link>
            <span className="text-zinc-700">
              Day {today.sprint.day} of {today.sprint.days} · {today.sprint.remainingPoints}{' '}
              {today.sprint.remainingPoints === 1 ? 'pt' : 'pts'} left
            </span>
            <SprintHealthBadge health={today.sprint.health} />
          </div>
        ) : (
          <p className="text-zinc-700">You have no work in an active sprint.</p>
        )}
        <p>
          <Link href="/credits" className="inline-flex items-center gap-1.5 text-zinc-800 hover:underline">
            <span aria-hidden="true" className="text-amber-500">
              ★
            </span>
            <span className="font-semibold text-zinc-900">{today.credits.thisMonth}</span> credit points this month
            {today.credits.rank !== null && (
              <span className="text-zinc-600"> · #{today.credits.rank} on the leaderboard</span>
            )}
          </Link>
        </p>
      </div>
    </div>
  );
}
