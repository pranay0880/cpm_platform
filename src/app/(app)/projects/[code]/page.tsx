import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { io } from 'next/cache';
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

type ReleaseRow = NonNullable<Awaited<ReturnType<typeof getProjectReleases>>>['releases'][number];

function StatusBadge({ released, late }: { released: boolean; late: boolean }) {
  const style = released
    ? 'bg-green-50 text-green-800 ring-green-200'
    : late
      ? 'bg-red-50 text-red-800 ring-red-200'
      : 'bg-brand-50 text-brand-800 ring-brand-200';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${style}`}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {released ? 'Released' : late ? 'Overdue' : 'Unreleased'}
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
  await io();
  const today = new Date();
  const canCreate = canManageReleases(user, data.project);
  const releases = data.releases.filter((release) => {
    const released = release.state === 'released';
    return activeFilter === null || (activeFilter === 'released') === released;
  });
  const releasedCount = data.releases.filter((release) => release.state === 'released').length;
  const counts: Record<ReleaseFilter | 'all', number> = {
    all: data.releases.length,
    released: releasedCount,
    unreleased: data.releases.length - releasedCount,
  };
  // The next release to ship: the earliest unreleased one with a target date.
  const next = data.releases
    .filter((release) => release.state !== 'released' && release.targetDate)
    .sort((a, b) => a.targetDate!.getTime() - b.targetDate!.getTime())[0];

  return (
    <>
      <p className="text-sm text-zinc-600">{data.project.name}</p>
      <div className="flex flex-wrap items-end gap-4">
        <h1 className="text-2xl font-bold text-zinc-900">Releases</h1>
        {canCreate && (
          <Link
            href={`/projects/${projectCode}/releases/new`}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <span aria-hidden="true">＋</span>
            Create release
          </Link>
        )}
      </div>
      <ProjectTabs projectCode={projectCode} active="releases" />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter releases">
          <ul className="flex rounded-full bg-zinc-100 p-1">
            {([null, ...RELEASE_FILTERS] as const).map((value) => {
              const active = activeFilter === value;
              const label = value === null ? 'All' : value === 'released' ? 'Released' : 'Unreleased';
              return (
                <li key={label}>
                  <Link
                    href={value === null ? `/projects/${projectCode}` : `/projects/${projectCode}?status=${value}`}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                      active ? 'bg-white text-brand-900 shadow-tile' : 'text-zinc-700 hover:text-zinc-900'
                    }`}
                  >
                    {label}
                    <span
                      className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-brand-50 text-brand-800' : 'bg-zinc-200/70 text-zinc-600'}`}
                    >
                      {counts[value ?? 'all']}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {releases.length > 0 && (
          <BarLegend
            showValues={false}
            segments={[
              { label: 'Done', value: 0, tone: 'done' },
              { label: 'In progress', value: 0, tone: 'progress' },
              { label: 'To do', value: 0, tone: 'todo' },
            ]}
          />
        )}
      </div>

      {next?.targetDate && activeFilter !== 'released' && (
        <NextUp release={next} projectCode={projectCode} today={today} />
      )}

      {releases.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-10 text-center">
          <p aria-hidden="true" className="text-3xl text-zinc-400">
            ◆
          </p>
          <p className="mt-2 text-sm text-zinc-700">
            {activeFilter ? 'No releases match this filter.' : 'This project has no releases yet.'}
          </p>
          {!activeFilter && canCreate && (
            <Link
              href={`/projects/${projectCode}/releases/new`}
              className="mt-3 inline-block rounded-full bg-brand-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              Create the first release
            </Link>
          )}
        </div>
      ) : (
        <ol aria-label={`Releases of ${data.project.name}`} className="relative mt-6 space-y-4 pl-8">
          <span aria-hidden="true" className="absolute top-3 bottom-3 left-3 w-0.5 rounded-full bg-zinc-200" />
          {releases.map((release) => (
            <ReleaseCard key={release.id} release={release} projectCode={projectCode} today={today} />
          ))}
        </ol>
      )}
    </>
  );
}

const DAY_MS = 86_400_000;

/** "in 5 days", "today", "3 days late". */
function relativeDue(target: Date, today: Date): { text: string; late: boolean } {
  const days = Math.round(
    (Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate()) -
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) /
      DAY_MS,
  );
  if (days === 0) return { text: 'due today', late: false };
  if (days > 0) return { text: `in ${days} ${days === 1 ? 'day' : 'days'}`, late: false };
  return { text: `${-days} ${days === -1 ? 'day' : 'days'} late`, late: true };
}

function percentOf(progress: ReleaseProgress) {
  const total = progress.done + progress.inProgress + progress.todo;
  return { total, percent: total === 0 ? 0 : Math.round((progress.done / total) * 100) };
}

function NextUp({ release, projectCode, today }: { release: ReleaseRow; projectCode: string; today: Date }) {
  const due = relativeDue(release.targetDate!, today);
  const { total, percent } = percentOf(release.progress);
  return (
    <section
      aria-label="Next release"
      className="relative mt-5 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-violet-500 p-5 text-white shadow-card"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 -right-2 text-[8rem] leading-none text-white/10 select-none"
      >
        ◆
      </span>
      <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-white/80 uppercase">Next up</p>
          <p className="mt-1 text-xl font-bold">
            <Link
              href={`/projects/${projectCode}/releases/${release.number}`}
              className="hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {release.label} {release.name}
            </Link>
          </p>
          <p className="mt-0.5 text-sm text-white/90">
            Target {formatDate(release.targetDate!)} ·{' '}
            <span className={`font-semibold ${due.late ? 'rounded bg-white/20 px-1' : ''}`}>{due.text}</span>
          </p>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <div className="text-right">
            <p className="text-3xl leading-none font-bold tabular-nums">{percent}%</p>
            <p className="mt-1 text-xs text-white/80">
              {release.progress.done} of {total} {total === 1 ? 'item' : 'items'} done
            </p>
          </div>
          <div
            aria-hidden="true"
            className="h-14 w-14 rounded-full"
            style={{
              background: `conic-gradient(white ${percent * 3.6}deg, rgb(255 255 255 / 0.25) 0)`,
              mask: 'radial-gradient(circle, transparent 58%, black 60%)',
              WebkitMask: 'radial-gradient(circle, transparent 58%, black 60%)',
            }}
          />
        </div>
      </div>
    </section>
  );
}

function ReleaseCard({ release, projectCode, today }: { release: ReleaseRow; projectCode: string; today: Date }) {
  const released = release.state === 'released';
  const { total, percent } = percentOf(release.progress);
  const due = !released && release.targetDate ? relativeDue(release.targetDate, today) : null;
  return (
    <li className="relative">
      {/* Timeline node. */}
      <span
        aria-hidden="true"
        className={`absolute top-5 -left-[1.6rem] flex h-5 w-5 items-center justify-center rounded-full text-[10px] ring-4 ring-white ${
          released ? 'bg-green-600 text-white' : due?.late ? 'bg-red-600 text-white' : 'bg-brand-700 text-white'
        }`}
      >
        {released ? '✓' : '◆'}
      </span>
      <article className="group relative rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-tile transition hover:-translate-y-0.5 hover:shadow-card">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs font-semibold text-zinc-700 tabular-nums">
                {release.label}
              </span>
              <h2 className="text-base font-bold text-zinc-900">
                <Link
                  href={`/projects/${projectCode}/releases/${release.number}`}
                  className="after:absolute after:inset-0 after:rounded-2xl hover:text-brand-800 focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-700"
                >
                  {release.name}
                </Link>
              </h2>
              <StatusBadge released={released} late={due?.late ?? false} />
            </div>
            {release.description && <p className="mt-1.5 line-clamp-2 text-sm text-zinc-600">{release.description}</p>}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
              <span>
                <span className="text-zinc-500">Start</span>{' '}
                <span className="font-medium text-zinc-800">
                  {release.startDate ? formatDate(release.startDate) : 'Not set'}
                </span>
              </span>
              <span aria-hidden="true" className="text-zinc-300">
                →
              </span>
              <span>
                <span className="text-zinc-500">{released ? 'Released' : 'Target'}</span>{' '}
                <span className="font-medium text-zinc-800">
                  {release.targetDate ? formatDate(release.targetDate) : 'Not set'}
                </span>
              </span>
              {due && (
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${
                    due.late ? 'bg-red-50 text-red-800 ring-red-200' : 'bg-brand-50 text-brand-800 ring-brand-200'
                  }`}
                >
                  {due.text}
                </span>
              )}
            </p>
          </div>
          <div className="w-full sm:w-64">
            <p className="flex items-baseline justify-between text-xs text-zinc-600">
              <span>
                <span className="text-lg font-bold text-zinc-900 tabular-nums">{percent}%</span> done
              </span>
              <span className="tabular-nums">
                {total === 0 ? 'No items yet' : `${release.progress.done} / ${total} items`}
              </span>
            </p>
            <SegmentedBar
              className="mt-1.5"
              size="lg"
              label={
                total === 0
                  ? 'No items yet'
                  : `${release.progress.done} done, ${release.progress.inProgress} in progress, ${release.progress.todo} to do`
              }
              segments={[
                { label: 'Done', value: release.progress.done, tone: 'done' },
                { label: 'In progress', value: release.progress.inProgress, tone: 'progress' },
                { label: 'To do', value: release.progress.todo, tone: 'todo' },
              ]}
            />
            {total > 0 && (
              <p className="mt-1.5 flex gap-3 text-[11px] text-zinc-500 tabular-nums">
                <span>{release.progress.inProgress} in progress</span>
                <span>{release.progress.todo} to do</span>
              </p>
            )}
          </div>
        </div>
      </article>
    </li>
  );
}
