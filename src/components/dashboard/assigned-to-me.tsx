import Link from 'next/link';
import { requireUser } from '@/lib/auth/dal';
import { ASSIGNED_PAGE_SIZE, getAssignedOpenTasks } from '@/lib/services/tasks';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';

const linkClass =
  'text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded';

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
        {result.pageCount > 1 && (
          <nav aria-label="Assigned to me pages">
            <ul className="flex gap-2">
              {Array.from({ length: result.pageCount }, (_, index) => index + 1).map((pageNumber) => (
                <li key={pageNumber}>
                  {pageNumber === result.page ? (
                    <span aria-current="page" className="font-semibold">
                      {pageNumber}
                    </span>
                  ) : (
                    <Link href={`/?page=${pageNumber}`} className={linkClass}>
                      <span className="sr-only">Page </span>
                      {pageNumber}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </>
  );
}
