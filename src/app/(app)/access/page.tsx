import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canManageAccess, canManageAdmins } from '@/lib/auth/permissions';
import { ACCESS_LEVEL_LABELS, type AccessLevel } from '@/lib/auth/roles';
import { listAccessHistory, listAccessPeople } from '@/lib/services/access';
import { formatDate, formatDateTime } from '@/lib/format';
import { AccessTable } from '@/components/access/access-table';

export const metadata: Metadata = { title: 'Access' };

const HISTORY_SIZE = 15;

export default function AccessPage() {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading access…</p>}>
        <AccessView />
      </Suspense>
    </main>
  );
}

/** Who can use Cadence and as what. Admins and Managers change it (only Admins touch Admin access); others get a 404. */
async function AccessView() {
  const user = await requireUser();
  const canEdit = canManageAccess(user);
  if (!canEdit) {
    notFound();
  }
  const [people, history] = await Promise.all([listAccessPeople(), listAccessHistory(HISTORY_SIZE)]);
  const withAccess = people.filter((person) => person.level !== null);
  const admins = withAccess.filter((person) => person.level === 'admin').length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Access</h1>
          <p className="mt-0.5 max-w-2xl text-sm text-zinc-600">
            Who can use Cadence and what they can do. Changes apply on the person’s next click; no sign-out needed.
          </p>
        </div>
        <ul aria-label="Summary" className="flex flex-wrap gap-2 text-xs">
          <li className="rounded-full bg-white px-3 py-1 text-zinc-800 shadow-tile ring-1 ring-zinc-200">
            <span className="text-sm font-bold tabular-nums">{withAccess.length}</span> with access
          </li>
          <li className="rounded-full bg-brand-50 px-3 py-1 text-brand-900 ring-1 ring-brand-200">
            <span className="text-sm font-bold tabular-nums">{admins}</span> {admins === 1 ? 'Admin' : 'Admins'}
          </li>
          <li className="rounded-full bg-zinc-100 px-3 py-1 text-zinc-700 ring-1 ring-zinc-200">
            <span className="text-sm font-bold tabular-nums">{people.length - withAccess.length}</span> without
          </li>
        </ul>
      </div>

      {!canManageAdmins(user) && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-700 ring-1 ring-zinc-200">
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
          </svg>
          As a Manager you can give, change and remove every level except Admin. Only an Admin can manage Admins.
        </p>
      )}

      <details className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/60 px-4 py-2.5 text-sm">
        <summary className="cursor-pointer font-semibold text-zinc-800">What each level can do</summary>
        <dl className="mt-2 grid gap-x-6 gap-y-1.5 pb-1 text-zinc-700 sm:grid-cols-2">
          {(
            [
              ['admin', 'Everything a Manager can, plus giving and removing Admin access.'],
              ['manager', 'Runs every project (sprints, releases, approvals, credit rules) and manages access.'],
              ['scrum_master', 'Runs the projects that list them as Scrum Master.'],
              ['team_lead', 'Works on tickets; same task rights as an Employee today.'],
              ['employee', 'Works on tickets assigned to them, and creates new ones.'],
            ] as [AccessLevel, string][]
          ).map(([level, text]) => (
            <div key={level} className="flex gap-2">
              <dt className="w-24 shrink-0 font-semibold text-zinc-900">{ACCESS_LEVEL_LABELS[level]}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 border-t border-zinc-200 pt-2 text-xs text-zinc-600">
          The people listed come from AuthX. Anyone AuthX marks as left the company loses access automatically. Changes
          made here are kept by Cadence, so re-importing users from AuthX doesn’t undo them.
        </p>
      </details>

      <div className="mt-5">
        <AccessTable
          canEdit={canEdit}
          canManageAdmins={canManageAdmins(user)}
          currentUserId={user.id}
          people={people.map((person) => ({
            id: person.id,
            name: person.name,
            email: person.email,
            jobTitle: person.jobTitle,
            team: person.team,
            avatar: person.avatar,
            level: person.level,
            source: person.source,
            changedLine:
              person.updatedByName && person.updatedAt
                ? `Set by ${person.updatedByName} · ${formatDate(person.updatedAt)}`
                : null,
          }))}
        />
      </div>

      <section aria-labelledby="history-heading" className="mt-8">
        <h2 id="history-heading" className="text-base font-bold text-zinc-900">
          Recent changes
        </h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-600">No access has been changed in Cadence yet.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {history.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-700">
                <span className="font-semibold text-zinc-900">{row.personName}</span>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs">
                  {row.from ? ACCESS_LEVEL_LABELS[row.from] : 'No access'}
                </span>
                <span aria-hidden="true" className="text-zinc-400">
                  →
                </span>
                <span className="sr-only">to</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    row.to ? 'bg-brand-50 text-brand-800' : 'bg-red-50 text-red-800'
                  }`}
                >
                  {row.to ? ACCESS_LEVEL_LABELS[row.to] : 'No access'}
                </span>
                <span className="text-xs text-zinc-500">
                  by {row.byName} · {formatDateTime(row.at)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
