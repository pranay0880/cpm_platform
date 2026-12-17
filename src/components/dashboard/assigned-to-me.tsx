import Link from 'next/link';
import { requireUser } from '@/lib/auth/dal';
import { ASSIGNED_PAGE_SIZE, getAssignedOpenTasks } from '@/lib/services/tasks';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';

const linkClass =
  'text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded';

const pagerButton =
  'rounded-md border border-zinc-300 px-2.5 py-1 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';

/** Page numbers to show: the first, the last, and the current one with a neighbour each side; null marks a gap. */
function pageWindow(page: number, pageCount: number): (number | null)[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount));
  const sorted = [...wanted].sort((a, b) => a - b);
  return sorted.flatMap((n, index) => (index > 0 && n - sorted[index - 1] > 1 ? [null, n] : [n]));
}

/**
 * Previous, page numbers and Next. Links keep the scroll position (scroll={false}), so changing pages doesn't jump
 * back to the top of the dashboard.
 */
function Pager({ page, pageCount }: { page: number; pageCount: number }) {
  const href = (n: number) => (n === 1 ? '/' : `/?page=${n}`);
  return (
    <nav aria-label="Assigned to me pages">
      <ul className="flex flex-wrap items-center gap-1.5">
        <li>
          {page > 1 ? (
            <Link href={href(page - 1)} scroll={false} className={`${pagerButton} text-brand-800 hover:bg-zinc-50`}>
              Previous<span className="sr-only"> page</span>
            </Link>
          ) : (
            <span aria-disabled="true" className={`${pagerButton} cursor-not-allowed text-zinc-400`}>
              Previous<span className="sr-only"> page</span>
            </span>
          )}
        </li>
        {pageWindow(page, pageCount).map((n, index) =>
          n === null ? (
            <li key={`gap-${index}`} aria-hidden="true" className="px-1 text-zinc-500">
              …
            </li>
          ) : (
            <li key={n}>
              {n === page ? (
                <span aria-current="page" className="px-1.5 font-semibold">
                  <span className="sr-only">Page </span>
                  {n}
                </span>
              ) : (
                <Link href={href(n)} scroll={false} className={`px-1.5 ${linkClass}`}>
                  <span className="sr-only">Page </span>
                  {n}
                </Link>
              )}
            </li>
          ),
        )}
        <li>
          {page < pageCount ? (
            <Link href={href(page + 1)} scroll={false} className={`${pagerButton} text-brand-800 hover:bg-zinc-50`}>
              Next<span className="sr-only"> page</span>
            </Link>
          ) : (
            <span aria-disabled="true" className={`${pagerButton} cursor-not-allowed text-zinc-400`}>
              Next<span className="sr-only"> page</span>
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}

/** Open tasks assigned to the signed-in user. Reads the session: render inside <Suspense>. */
export async function AssignedToMe({ page }: { page: Promise<number> }) {
  const user = await requireUser();
  const result = await getAssignedOpenTasks(user.id, await page);

  if (result.total === 0) {
    return <p className="px-4 py-6 text-sm text-zinc-700">No open tasks are assigned to you.</p>;
  }

  const first = (result.page - 1) * ASSIGNED_PAGE_SIZE + 1;
  const last = first + result.rows.length - 1;

  return (
    <>
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Open tasks assigned to you, highest priority first</caption>
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs font-semibold text-zinc-600">
            <th scope="col" className="w-10 px-4 py-2">
              <abbr title="Type" className="no-underline">
                T
              </abbr>
            </th>
            <th scope="col" className="w-24 px-2 py-2">
              Key
            </th>
            <th scope="col" className="px-2 py-2">
              Summary
            </th>
            <th scope="col" className="w-12 px-4 py-2 text-center">
              <abbr title="Priority" className="no-underline">
                P
              </abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row) => {
            const href = `/tasks/${row.taskCode}`;
            return (
              <tr key={row.id} className="border-b border-zinc-200 last:border-b-0 hover:bg-zinc-50">
                <td className="px-4 py-2.5">
                  <TaskTypeIcon type={row.type} />
                </td>
                <td className="whitespace-nowrap px-2 py-2.5">
                  <Link href={href} className={linkClass}>
                    {row.taskCode}
                  </Link>
                </td>
                <td className="px-2 py-2.5">
                  {row.parentCode && <span className="text-zinc-800">{row.parentCode} / </span>}
                  <Link href={href} className={linkClass}>
                    {row.title}
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  <span className="flex justify-center">
                    <PriorityIcon priority={row.priority} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-2.5 text-sm text-zinc-800">
        <p>
          <strong>
            {first}–{last}
          </strong>{' '}
          of {result.total}
        </p>
        {result.pageCount > 1 && <Pager page={result.page} pageCount={result.pageCount} />}
      </div>
    </>
  );
}
