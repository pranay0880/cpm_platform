import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { getApprovalInbox } from '@/lib/services/approvals';
import { formatDateTime } from '@/lib/format';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { Avatar } from '@/components/people/avatar';

export const metadata: Metadata = { title: 'Approvals' };

export default function ApprovalsPage() {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <h1 className="text-2xl font-semibold text-zinc-900">Approvals</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading approvals…</p>}>
        <Inbox />
      </Suspense>
    </main>
  );
}

/**
 * Tickets waiting for approval in the projects the user approves for (docs/design.md §4.2), longest-waiting first.
 * Approve and Reject are on each ticket's page, next to its details and comments.
 */
async function Inbox() {
  const user = await requireUser();
  if (user.role !== 'manager' && user.role !== 'scrum_master') {
    return (
      <p className="mt-4 text-sm text-zinc-800">
        Approvals are decided by Managers and each project’s Scrum Masters. When one of your tickets is approved or
        rejected, you’re notified.
      </p>
    );
  }
  const inbox = await getApprovalInbox(user);
  const toDecide = inbox.rows.filter((row) => !row.own).length;

  if (inbox.approvalStatuses === 0) {
    return (
      <p className="mt-4 max-w-3xl text-sm text-zinc-800">
        {user.role === 'scrum_master'
          ? 'None of your projects has a status that requires approval. '
          : 'No project has a status that requires approval. '}
        Mark one in a project’s <span className="font-medium">Settings → Workflow and approvals</span>, for example In
        Review; tickets moved into it then wait here for a decision.
      </p>
    );
  }

  return (
    <>
      <p className="mt-1 text-sm text-zinc-700">
        {toDecide === 0
          ? 'Nothing is waiting for your decision.'
          : `${toDecide} ${toDecide === 1 ? 'ticket waits' : 'tickets wait'} for your decision. Open one to approve or reject it.`}
        {user.role === 'scrum_master' ? ' Shows the projects where you are Scrum Master.' : ''}
      </p>

      {inbox.rows.length > 0 && (
        <ul className="mt-4 divide-y divide-zinc-200 border-y border-zinc-200">
          {inbox.rows.map((row) => (
            <li key={row.taskCode} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
              <TaskTypeIcon type={row.type} />
              <div className="min-w-0 flex-1">
                <Link href={`/tasks/${row.taskCode}`} className="block truncate text-brand-800 hover:underline">
                  <span className="mr-1.5 text-zinc-700">{row.taskCode}</span>
                  {row.title}
                </Link>
                <p className="mt-0.5 text-xs text-zinc-600">
                  {row.projectName} · {row.status}
                  {row.approveTo ? ` · approve → ${row.approveTo}` : ''} · reject → {row.rejectTo}
                </p>
                <p className="text-xs text-zinc-600">
                  {row.requestedBy ? `Sent by ${row.requestedBy.name} · ` : ''}waiting since{' '}
                  {formatDateTime(row.waitingSince)}
                </p>
              </div>
              {row.own && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-700">
                  You sent this · someone else decides
                </span>
              )}
              {row.assignee && (
                <span title={`Assignee: ${row.assignee.name}`}>
                  <Avatar userId={row.assignee.id} name={row.assignee.name} avatar={row.assignee.avatar} />
                </span>
              )}
              {!row.own && (
                <Link
                  href={`/tasks/${row.taskCode}`}
                  className="rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                >
                  Review<span className="sr-only"> {row.taskCode}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
