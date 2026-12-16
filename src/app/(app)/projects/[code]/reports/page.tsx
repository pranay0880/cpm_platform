import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { formatDate } from '@/lib/format';
import { getSprintReport, type SprintPanel } from '@/lib/services/sprint-reports';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { BurndownChart, VelocityChart } from '@/components/reports/charts';

type Props = PageProps<'/projects/[code]/reports'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).code} reports` };
}

export default function ReportsPage({ params, searchParams }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading reports…</p>}>
        <ReportsView
          code={params.then((value) => value.code)}
          sprint={searchParams.then((value) => (typeof value.sprint === 'string' ? value.sprint : null))}
        />
      </Suspense>
    </main>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
      <dt className="text-xs font-medium text-zinc-600">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-zinc-900">
        {value}
        <span className="ml-1 text-sm font-normal text-zinc-600">pts</span>
      </dd>
      {hint && <dd className="text-xs text-zinc-600">{hint}</dd>}
    </div>
  );
}

function Panel({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-6 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5">
      <h2 id={id} className="text-base font-semibold text-zinc-900">
        {title}
      </h2>
      {subtitle && <p className="mt-0.5 text-sm text-zinc-600">{subtitle}</p>}
      {children}
    </section>
  );
}

function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-brand-800 hover:underline">Show data table</summary>
      <table className="mt-2 w-full max-w-xl text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-zinc-200 text-xs text-zinc-600">
            {head.map((cell) => (
              <th key={cell} scope="col" className="py-1.5 pr-4 font-semibold">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-zinc-100">
              {row.map((cell, cellIndex) =>
                cellIndex === 0 ? (
                  <th key={cellIndex} scope="row" className="py-1.5 pr-4 font-medium text-zinc-800">
                    {cell}
                  </th>
                ) : (
                  <td key={cellIndex} className="py-1.5 pr-4 text-zinc-800 tabular-nums">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const STATE_LABEL: Record<SprintPanel['state'], string> = { active: 'Active', planned: 'Planned', closed: 'Completed' };

function dates(start: Date | null, end: Date | null): string {
  return start && end ? `${formatDate(start)} – ${formatDate(end)}` : 'No dates yet';
}

/** One sprint: its burndown, or for a sprint that hasn't started, what is planned into it. */
function SprintCard({
  id,
  role,
  panel,
  projectCode,
}: {
  id: string;
  role: string;
  panel: SprintPanel;
  projectCode: string;
}) {
  const subtitle = `${dates(panel.startDate, panel.endDate)} · ${STATE_LABEL[panel.state]}${
    panel.goal ? ` · Goal: ${panel.goal}` : ''
  }`;
  if (panel.kind === 'planned') {
    return (
      <Panel id={id} title={`${role} · ${panel.name}`} subtitle={subtitle}>
        <dl className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
            <dt className="text-xs font-medium text-zinc-600">Items planned</dt>
            <dd className="mt-1 text-2xl font-semibold text-zinc-900">{panel.items}</dd>
          </div>
          <Stat label="Planned" value={panel.points} />
        </dl>
        <p className="mt-4 text-sm text-zinc-700">
          Not started yet. Its burndown appears once it’s started from the{' '}
          <Link href={`/projects/${projectCode}/backlog`} className="text-brand-800 hover:underline">
            backlog
          </Link>
          .
        </p>
      </Panel>
    );
  }
  return (
    <Panel id={id} title={`${role} · ${panel.name}`} subtitle={subtitle}>
      <dl className="mt-4 grid grid-cols-2 gap-3">
        <Stat label="At start" value={panel.startPoints} />
        <Stat label="Completed" value={panel.completedPoints} />
        <Stat label="Remaining" value={panel.remainingPoints} />
        <Stat label="Added after start" value={panel.addedPoints} />
      </dl>
      <div className="mt-5">
        <BurndownChart
          data={panel.burndown.map(({ label, remaining, ideal }) => ({ label, remaining, ideal }))}
          summary={`Burndown for ${panel.name}: ${panel.startPoints} story points at the start, ${panel.remainingPoints} remaining.`}
        />
      </div>
      <DataTable
        caption={`Burndown for ${panel.name}`}
        head={['Day', 'Remaining (pts)', 'Ideal (pts)']}
        rows={panel.burndown.map((point) => [point.label, point.remaining ?? '—', point.ideal])}
      />
    </Panel>
  );
}

async function ReportsView({ code, sprint }: { code: Promise<string>; sprint: Promise<string | null> }) {
  await requireUser();
  const projectCode = decodeURIComponent(await code);
  const report = await getSprintReport(projectCode, await sprint);
  if (!report) {
    notFound();
  }
  const { current, previous } = report;
  const completedCount = report.velocity.filter((bar) => !bar.inProgress).length;

  return (
    <>
      <p className="text-sm text-zinc-700">{report.project.name}</p>
      <h1 className="text-2xl font-semibold text-zinc-900">Reports</h1>
      <ProjectTabs projectCode={projectCode} active="reports" />

      {report.sprints.length > 0 && (
        <nav aria-label="Sprint" className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-zinc-600 uppercase">Sprint:</span>
          {report.sprints.map((item) => {
            const isCurrent = item.id === current?.id;
            return (
              <Link
                key={item.id}
                href={`/projects/${projectCode}/reports?sprint=${item.id}`}
                aria-current={isCurrent ? 'page' : undefined}
                className={`rounded-full px-3 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  isCurrent
                    ? 'bg-brand-700 font-medium text-white'
                    : 'bg-white text-zinc-800 ring-1 ring-zinc-200 hover:bg-brand-50'
                }`}
              >
                {item.name}
                {item.state !== 'closed' && (
                  <span className={isCurrent ? 'text-brand-100' : 'text-zinc-500'}> · {STATE_LABEL[item.state]}</span>
                )}
              </Link>
            );
          })}
        </nav>
      )}

      {current ? (
        // The sprint in focus next to the one before it; stacked on narrow screens.
        <div className={`grid gap-x-6 ${previous ? 'xl:grid-cols-2' : ''}`}>
          <SprintCard
            id="current-sprint-title"
            role={current.state === 'closed' ? 'Sprint' : 'Current sprint'}
            panel={current}
            projectCode={projectCode}
          />
          {previous ? (
            <SprintCard id="previous-sprint-title" role="Previous sprint" panel={previous} projectCode={projectCode} />
          ) : null}
        </div>
      ) : (
        <Panel id="burndown-title" title="Burndown">
          <p className="mt-2 text-sm text-zinc-700">
            No sprints yet. Create one from the{' '}
            <Link href={`/projects/${projectCode}/backlog`} className="text-brand-800 hover:underline">
              backlog
            </Link>{' '}
            to see its burndown.
          </p>
        </Panel>
      )}
      {current && !previous && (
        <p className="mt-2 text-xs text-zinc-600">The previous sprint appears here once a sprint has been completed.</p>
      )}
      <p className="mt-3 text-xs text-zinc-600">
        Remaining counts work in the sprint that isn’t done, at the end of each day. Story points use each item’s
        current estimate.
      </p>

      <Panel
        id="velocity-title"
        title="Velocity"
        subtitle={
          report.averageVelocity === null
            ? undefined
            : `Average ${report.averageVelocity} points completed per sprint, over the last ${completedCount} completed ${
                completedCount === 1 ? 'sprint' : 'sprints'
              }. A sprint in progress shows its points so far and isn’t counted in the average.`
        }
      >
        {report.velocity.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-700">Velocity appears once a sprint has started.</p>
        ) : (
          <>
            <div className="mt-4">
              <VelocityChart
                data={report.velocity.map(({ name, committed, completed }) => ({ name, committed, completed }))}
                average={report.averageVelocity}
                summary={`Velocity for the last ${report.velocity.length} sprints. Average ${report.averageVelocity ?? 0} points completed.`}
              />
            </div>
            <DataTable
              caption="Velocity by sprint"
              head={['Sprint', 'Committed (pts)', 'Completed (pts)']}
              rows={report.velocity.map((bar) => [bar.name, bar.committed ?? 'not recorded', bar.completed])}
            />
          </>
        )}
      </Panel>
    </>
  );
}
