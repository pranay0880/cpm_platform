import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectReleases, type ReleaseProgress } from '@/lib/services/releases';
import { formatDate } from '@/lib/format';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { BarLegend, SegmentedBar } from '@/components/reports/bars';

export async function generateMetadata({ params }: PageProps<'/projects/[code]'>): Promise<Metadata> {
  return { title: `${(await params).code} releases` };
}

const RELEASE_FILTERS = ['released', 'unreleased'] as const;
type ReleaseFilter = (typeof RELEASE_FILTERS)[number];

export default function ProjectReleasesPage({ params, searchParams }: PageProps<'/projects/[code]'>) {
  const filter = searchParams.then(
    (query): ReleaseFilter | null => RELEASE_FILTERS.find((value) => value === query.status) ?? null,
  );
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading releases…</p>}>
        <ReleasesView code={params.then((value) => value.code)} filter={filter} />
      </Suspense>
    </main>
  );
}

function ProgressBar({ progress }: { progress: ReleaseProgress }) {
  const total = progress.done + progress.inProgress + progress.todo;
  const label =
    total === 0 ? 'No tasks yet' : `${progress.done} done, ${progress.inProgress} in progress, ${progress.todo} to do`;
  const percent = total === 0 ? 0 : Math.round((progress.done / total) * 100);
  return (
    <div className="flex w-52 items-center gap-2">
      <SegmentedBar
        label={label}
        segments={[
          { label: 'Done', value: progress.done, tone: 'done' },
          { label: 'In progress', value: progress.inProgress, tone: 'progress' },
          { label: 'To do', value: progress.todo, tone: 'todo' },
        ]}
      />
      <span className="w-20 shrink-0 text-right text-xs text-zinc-700 tabular-nums">
        {total === 0 ? (
          'No tasks'
        ) : (
          <>
            <span className="font-semibold text-zinc-900">{percent}%</span> · {progress.done}/{total}
          </>
        )}
      </span>
    </div>
  );
}

function StatusBadge({ released }: { released: boolean }) {
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide ${
        released ? 'bg-green-100 text-green-900' : 'bg-brand-100 text-brand-900'
      }`}
    >
      {released ? 'Released' : 'Unreleased'}
    </span>
  );
}

async function ReleasesView({ code, filter }: { code: Promise<string>; filter: Promise<ReleaseFilter | null> }) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const [data, activeFilter] = await Promise.all([getProjectReleases(projectCode), filter]);
  if (!data) {
    notFound();
  }
  const canCreate = canManageReleases(user, data.project);
  const releases = data.releases.filter((release) => {
    const released = release.state === 'released';
    return activeFilter === null || (activeFilter === 'released') === released;
  });

  return (
    <>
      <p className="text-sm text-zinc-700">{data.project.name}</p>
      <div className="flex flex-wrap items-end gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900">Releases</h1>
        {canCreate && (
          <Link
            href={`/projects/${projectCode}/releases/new`}
            className="ml-auto rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            Create release
          </Link>
        )}
      </div>
      <ProjectTabs projectCode={projectCode} active="releases" />

      <nav aria-label="Quick filters" className="mt-4 flex items-center gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600">Quick filters:</span>
        <ul className="flex gap-1">
          {RELEASE_FILTERS.map((value) => {
            const active = activeFilter === value;
            return (
              <li key={value}>
                <Link
                  href={active ? `/projects/${projectCode}` : `/projects/${projectCode}?status=${value}`}
                  className={`rounded px-2.5 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    active ? 'bg-zinc-200 font-medium text-zinc-900' : 'text-zinc-800 hover:bg-zinc-100'
                  }`}
                >
                  {value === 'released' ? 'Released' : 'Unreleased'}
                  {active && <span className="sr-only"> (active, select to remove)</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {releases.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-700">
          {activeFilter ? 'No releases match this filter.' : 'This project has no releases yet.'}
          {!activeFilter && canCreate && (
            <>
              {' '}
              <Link href={`/projects/${projectCode}/releases/new`} className="text-brand-800 underline">
                Create the first release
              </Link>
              .
            </>
          )}
        </p>
      ) : (
        <>
          <div className="mt-5">
            <BarLegend
              showValues={false}
              segments={[
                { label: 'Done', value: 0, tone: 'done' },
                { label: 'In progress', value: 0, tone: 'progress' },
                { label: 'To do', value: 0, tone: 'todo' },
              ]}
            />
          </div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse text-sm">
              <caption className="sr-only">Releases of {data.project.name}</caption>
              <thead>
                <tr className="border-b-2 border-zinc-200 text-left text-zinc-700">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Version
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Progress
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Start date
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Release date
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Description
                  </th>
                </tr>
              </thead>
              <tbody>
                {releases.map((release) => (
                  <tr key={release.id} className="border-b border-zinc-200 align-top">
                    <th scope="row" className="px-3 py-2.5 text-left font-normal">
                      <Link
                        href={`/projects/${projectCode}/releases/${release.number}`}
                        className="text-brand-800 hover:underline"
                      >
                        {release.label} {release.name}
                      </Link>
                    </th>
                    <td className="px-3 py-2.5">
                      <StatusBadge released={release.state === 'released'} />
                    </td>
                    <td className="px-3 py-2.5">
                      <ProgressBar progress={release.progress} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-zinc-800">
                      {release.startDate ? formatDate(release.startDate) : ''}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-zinc-800">
                      {release.targetDate ? formatDate(release.targetDate) : ''}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-800">{release.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
