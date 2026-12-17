import type { BurndownPoint } from '@/lib/services/sprint-reports';

const pts = (value: number) => `${value} ${value === 1 ? 'pt' : 'pts'}`;

/** Points done out of all points in the sprint (start + added). */
export function CompletionBar({
  panel,
}: {
  panel: { name: string; completedPoints: number; remainingPoints: number };
}) {
  const total = panel.completedPoints + panel.remainingPoints;
  const percent = total > 0 ? Math.round((panel.completedPoints / total) * 100) : 0;
  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-zinc-700">
          {pts(panel.completedPoints)} of {pts(total)} done
        </span>
        <span className="font-semibold text-zinc-900">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${panel.name}: points done`}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-brand-100"
      >
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** The expandable day-by-day table under a burndown: remaining, ideal and the gap between them. */
export function BurndownTable({ panel }: { panel: { name: string; burndown: BurndownPoint[] } }) {
  return (
    <details className="group mt-4 rounded-xl border border-zinc-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
        <span>Day-by-day details</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
          className="text-zinc-500 group-open:rotate-180"
        >
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </summary>
      <div className="overflow-x-auto border-t border-zinc-200">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Burndown for {panel.name}, day by day</caption>
          <thead>
            <tr className="bg-zinc-50 text-xs text-zinc-600">
              <th scope="col" className="px-4 py-2 font-semibold">
                Day
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Remaining
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Ideal
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Against ideal
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {panel.burndown.map((point, index) => {
              const gap = point.remaining === null ? null : Math.round((point.remaining - point.ideal) * 10) / 10;
              return (
                <tr key={point.day + index}>
                  <th scope="row" className="px-4 py-2 font-medium text-zinc-800">
                    {point.label}
                  </th>
                  <td className="px-4 py-2 text-right text-zinc-800 tabular-nums">
                    {point.remaining === null ? '—' : pts(point.remaining)}
                  </td>
                  <td className="px-4 py-2 text-right text-zinc-600 tabular-nums">{pts(point.ideal)}</td>
                  <td className="px-4 py-2 text-right text-zinc-800 tabular-nums">
                    {gap === null
                      ? '—'
                      : gap > 0
                        ? `${pts(gap)} behind`
                        : gap < 0
                          ? `${pts(-gap)} ahead`
                          : 'On the line'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
