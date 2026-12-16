import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canCreateWorkItem } from '@/lib/auth/permissions';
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
  const data = await getReleaseDetail(projectCode, releaseNumber, activeView);
  if (!data) {
    notFound();
  }
  const { release, progress, rows } = data;
  const total = progress.done + progress.inProgress + progress.todo;
  const counts: Record<ReleaseView, number> = {
    all: total,
    done: progress.done,
    in_progress: progress.inProgress,
    todo: progress.todo,
  };
  const percent = (value: number) => `${total === 0 ? 0 : (value / total) * 100}%`;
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

      <div
        role="img"
        aria-label={`${progress.done} done, ${progress.inProgress} in progress, ${progress.todo} to do`}
        className="mt-5 flex h-3 w-full max-w-3xl overflow-hidden rounded-full bg-zinc-300"
      >
        <span className="bg-green-700" style={{ width: percent(progress.done) }} />
        <span className="bg-blue-600" style={{ width: percent(progress.inProgress) }} />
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
