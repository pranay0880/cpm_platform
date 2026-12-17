import { BarLegend, SegmentedBar, type BarSegment } from '@/components/reports/bars';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canCreateWorkItem, canManageReleases } from '@/lib/auth/permissions';
import { getProjectRoles } from '@/lib/services/project-roles';
import { ConfirmAction } from '@/components/ui/confirm-action';
import { markReleased } from './actions';
import { CreateMenu } from '@/components/create/create-menu';
import { getReleaseDetail, RELEASE_VIEWS, type ReleaseView } from '@/lib/services/releases';
import { formatDate } from '@/lib/format';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';
import { StatusLozenge } from '@/components/tasks/status-lozenge';

type Props = PageProps<'/projects/[code]/releases/[number]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code, number } = await params;
  return { title: `${code} R${number}` };
}

const VIEW_LABELS: Record<ReleaseView, string> = {
  all: 'All',
  done: 'Done',
  in_progress: 'In progress',
  todo: 'To do',
};

export default function ReleasePage({ params, searchParams }: Props) {
  const view = searchParams.then((query): ReleaseView => RELEASE_VIEWS.find((value) => value === query.view) ?? 'all');
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading release…</p>}>
        <ReleaseContent params={params} view={view} />
      </Suspense>
    </main>
  );
}

async function ReleaseContent({ params, view }: { params: Props['params']; view: Promise<ReleaseView> }) {
  const user = await requireUser();
  const canCreate = canCreateWorkItem();
  const { code, number } = await params;
  const projectCode = decodeURIComponent(code);
  const releaseNumber = Number(number);
  if (!Number.isInteger(releaseNumber) || releaseNumber < 1) {
    notFound();
  }
  const activeView = await view;
  const [data, roles] = await Promise.all([
    getReleaseDetail(projectCode, releaseNumber, activeView),
    getProjectRoles(projectCode),
  ]);
  if (!data) {
    notFound();
  }
  const canRelease = canManageReleases(user, roles);
  const { release, progress, rows } = data;
  const total = progress.done + progress.inProgress + progress.todo;
  const counts: Record<ReleaseView, number> = {
    all: total,
    done: progress.done,
    in_progress: progress.inProgress,
    todo: progress.todo,
  };
  const percentDone = total === 0 ? 0 : Math.round((progress.done / total) * 100);
  const releaseSegments: BarSegment[] = [
    { label: 'Done', value: progress.done, tone: 'done' },
    { label: 'In progress', value: progress.inProgress, tone: 'progress' },
    { label: 'To do', value: progress.todo, tone: 'todo' },
  ];
  const released = release.state === 'released';
  const basePath = `/projects/${projectCode}/releases/${releaseNumber}`;

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-zinc-700">
        <Link href={`/projects/${projectCode}`} className="hover:underline">
          {data.project.name} / Releases
        </Link>
      </nav>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">
          {release.label} {release.name}
        </h1>
        <span
          className={`rounded px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide ${
            released ? 'bg-green-100 text-green-900' : 'bg-brand-100 text-brand-900'
          }`}
        >
          {released ? 'Released' : 'Unreleased'}
        </span>
        {canCreate && (
          <div className="ml-auto">
            <CreateMenu query={{ project: projectCode, release: String(releaseNumber) }} />
          </div>
        )}
      </div>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-zinc-800">
        <div className="flex gap-1">
          <dt className="font-semibold">Start date:</dt>
          <dd>{release.startDate ? formatDate(release.startDate) : 'Not set'}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="font-semibold">Release date:</dt>
          <dd>{release.targetDate ? formatDate(release.targetDate) : 'Not set'}</dd>
        </div>
      </dl>
      {release.description && <p className="mt-2 text-sm text-zinc-800">{release.description}</p>}
      {!released && canRelease && (
        <div className="mt-4">
          <ConfirmAction
            label="Mark released"
            confirmLabel="Yes, mark released"
            confirmText={`Records ${release.label} as delivered today${
              release.targetDate ? ` (target ${formatDate(release.targetDate)})` : ''
            }. Milestones released by their target date count towards the project’s credit points. It can’t be undone.`}
            action={markReleased.bind(null, projectCode, releaseNumber)}
          />
        </div>
      )}

      <div className="mt-5 max-w-3xl rounded-xl border border-zinc-200/70 bg-white p-4 shadow-tile">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900">Progress</h2>
          <p className="text-sm text-zinc-700">
            <span className="text-lg font-semibold text-zinc-900">{percentDone}%</span> done
            {total > 0 && (
              <span className="text-zinc-600">
                {' '}
                · {progress.done} of {total} items
              </span>
            )}
          </p>
        </div>
        <SegmentedBar
          size="lg"
          className="mt-2"
          label={`${progress.done} done, ${progress.inProgress} in progress, ${progress.todo} to do`}
          segments={releaseSegments}
        />
        <div className="mt-2">
          <BarLegend segments={releaseSegments} />
        </div>
      </div>

      <nav aria-label="Filter work items" className="mt-5 border-b border-zinc-200">
        <ul className="flex gap-1">
          {RELEASE_VIEWS.map((value) => {
            const active = activeView === value;
            return (
              <li key={value}>
                <Link
                  href={value === 'all' ? basePath : `${basePath}?view=${value}`}
                  aria-current={active ? 'page' : undefined}
                  className={`-mb-px inline-block border-b-2 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    active
                      ? 'border-brand-700 font-semibold text-brand-800'
                      : 'border-transparent text-zinc-800 hover:text-zinc-950'
                  }`}
                >
                  <span className="text-lg font-semibold">{counts[value]}</span> {VIEW_LABELS[value]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-700">
          No work items here.
          {canCreate && activeView === 'all' && ' Use Create to add a story, bug, spike or epic to this release.'}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[48rem] border-collapse text-sm">
            <caption className="sr-only">
              {VIEW_LABELS[activeView]} work items in {release.label} {release.name}
            </caption>
            <thead>
              <tr className="border-b-2 border-zinc-200 text-left text-zinc-700">
                <th scope="col" className="w-8 px-2 py-2 font-semibold">
                  <abbr title="Priority">P</abbr>
                </th>
                <th scope="col" className="w-8 px-2 py-2 font-semibold">
                  <abbr title="Type">T</abbr>
                </th>
                <th scope="col" className="px-2 py-2 font-semibold">
                  Key
                </th>
                <th scope="col" className="px-2 py-2 font-semibold">
                  Summary
                </th>
                <th scope="col" className="px-2 py-2 font-semibold">
                  Assignee
                </th>
                <th scope="col" className="px-2 py-2 font-semibold">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.taskCode} className="border-b border-zinc-200">
                  <td className="px-2 py-2">
                    <PriorityIcon priority={row.priority} />
                  </td>
                  <td className="px-2 py-2">
                    <TaskTypeIcon type={row.type} />
                  </td>
                  <th scope="row" className="whitespace-nowrap px-2 py-2 text-left font-normal">
                    <Link href={`/tasks/${row.taskCode}`} className="text-brand-800 hover:underline">
                      {row.taskCode}
                    </Link>
                  </th>
                  <td className="px-2 py-2 text-zinc-900">{row.title}</td>
                  <td className="px-2 py-2 text-zinc-800">{row.assigneeName ?? 'Unassigned'}</td>
                  <td className="px-2 py-2">
                    {row.status && <StatusLozenge name={row.status.name} category={row.status.category} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
