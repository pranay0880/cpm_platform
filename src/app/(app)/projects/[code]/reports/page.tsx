import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { formatDate } from '@/lib/format';
import { getSprintReport, type SprintBurndown, type SprintPanel } from '@/lib/services/sprint-reports';
import { sprintHealth } from '@/lib/sprints/health';
import { SprintHealthBadge, StatTile } from '@/components/reports/stat-tile';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { BurndownChart, VelocityChart } from '@/components/reports/charts';
import { BurndownTable, CompletionBar } from '@/components/reports/sprint-details';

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
    <section aria-labelledby={id} className="card mt-6 p-5">
      <h2 id={id} className="flex items-center gap-2 text-base font-bold text-zinc-900">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-600" />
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
const STATE_PILL: Record<SprintPanel['state'], string> = {
  active: 'bg-brand-50 text-brand-800 ring-brand-200',
  planned: 'bg-zinc-100 text-zinc-700 ring-zinc-200',
  closed: 'bg-zinc-100 text-zinc-700 ring-zinc-200',
};

function dates(start: Date | null, end: Date | null): string {
  return start && end ? `${formatDate(start)} – ${formatDate(end)}` : 'No dates yet';
}

const pts = (value: number) => `${value} ${value === 1 ? 'pt' : 'pts'}`;

function healthOf(panel: SprintPanel) {
  return panel.kind === 'planned'
    ? sprintHealth({ state: 'planned', burndown: [], startPoints: 0, remainingPoints: 0 })
    : sprintHealth({
        state: panel.state === 'planned' ? 'planned' : panel.state,
        burndown: panel.burndown,
        startPoints: panel.startPoints,
        remainingPoints: panel.remainingPoints,
      });
}

/** "Day 6 of 10" for a running sprint, from its burndown (the first point is the start). */
function dayOf(panel: SprintBurndown): string | null {
  if (panel.state !== 'active') {
    return null;
  }
  const days = panel.burndown.length - 1;
  let today = 0;
  panel.burndown.forEach((point, index) => {
    if (point.remaining !== null) {
      today = index;
    }
  });
  return days > 0 ? `Day ${Math.max(1, today)} of ${days}` : null;
}

/** Sprint name, state, dates, goal and health: the top of the sprint dashboard. */
function SprintHeader({ id, eyebrow, panel }: { id: string; eyebrow: string; panel: SprintPanel }) {
  const health = healthOf(panel);
  const day = panel.kind === 'burndown' ? dayOf(panel) : null;
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">{eyebrow}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h2 id={id} className="text-xl font-semibold text-zinc-900">
            {panel.name}
          </h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STATE_PILL[panel.state]}`}>
            {STATE_LABEL[panel.state]}
          </span>
        </div>
        <p className="mt-1 text-sm text-zinc-600">
          {dates(panel.startDate, panel.endDate)}
          {day ? ` · ${day}` : ''}
        </p>
        {panel.goal && (
          <p className="mt-2 max-w-2xl text-sm text-zinc-800">
            <span className="font-medium">Goal:</span> {panel.goal}
          </p>
        )}
      </div>
      <SprintHealthBadge health={health} showDetail />
    </div>
  );
}

/** The sprint in focus: header, KPI cards, completion, burndown and its details. */
function SprintDashboard({ panel, projectCode }: { panel: SprintPanel; projectCode: string }) {
  const boardHref = `/projects/${projectCode}/board?sprint=${panel.id}`;
  const total = panel.kind === 'planned' ? 0 : panel.completedPoints + panel.remainingPoints;
  const eyebrow = panel.state === 'closed' ? 'Sprint' : 'Current sprint';
  if (panel.kind === 'planned') {
    return (
      <section
        aria-labelledby="sprint-title"
        className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 sm:p-6"
      >
        <SprintHeader id="sprint-title" eyebrow={eyebrow} panel={panel} />
        <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <StatTile label="Items planned" value={panel.items} icon="list" />
          <StatTile label="Points planned" value={panel.points} unit="pts" icon="flag" tone="brand" />
        </dl>
        <p className="mt-4 text-sm text-zinc-700">
          Not started yet. Its burndown appears once it’s started from the{' '}
          <Link href={`/projects/${projectCode}/backlog`} className="text-brand-800 hover:underline">
            backlog
          </Link>
          .
        </p>
      </section>
    );
  }
  return (
    <section
      aria-labelledby="sprint-title"
      className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-5 sm:p-6"
    >
      <SprintHeader id="sprint-title" eyebrow={eyebrow} panel={panel} />
      <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile
          label="At start"
          value={panel.startPoints}
          unit="pts"
          icon="flag"
          hint="Points committed when the sprint started"
        />
        <StatTile
          label="Completed"
          value={panel.completedPoints}
          unit="pts"
          icon="check"
          tone="brand"
          hint="Points moved to Done. Open the board"
          share={total > 0 ? panel.completedPoints / total : 0}
          href={boardHref}
        />
        <StatTile
          label="Remaining"
          value={panel.remainingPoints}
          unit="pts"
          icon="hourglass"
          tone="sky"
          hint="Points not done yet. Open the board"
          share={total > 0 ? panel.remainingPoints / total : 0}
          href={boardHref}
        />
        <StatTile
          label="Added after start"
          value={panel.addedPoints}
          unit="pts"
          icon="plus"
          tone={panel.addedPoints > 0 ? 'amber' : 'neutral'}
          hint={panel.addedPoints > 0 ? 'Scope grew during the sprint' : 'No scope change'}
          share={total > 0 ? panel.addedPoints / total : 0}
        />
      </dl>
      <CompletionBar panel={panel} />
      <div className="mt-6 rounded-xl border border-zinc-200/70 bg-white p-4 shadow-tile sm:p-5">
        <h3 className="text-sm font-semibold text-zinc-900">Burndown</h3>
        <p className="mt-0.5 text-xs text-zinc-600">
          Story points left at the end of each day, against the ideal straight line to zero.
        </p>
        <div className="mt-3">
          <BurndownChart
            data={panel.burndown.map(({ label, remaining, ideal }) => ({ label, remaining, ideal }))}
            summary={`Burndown for ${panel.name}: ${panel.startPoints} story points at the start, ${panel.remainingPoints} remaining.`}
          />
        </div>
      </div>
      <BurndownTable panel={panel} />
    </section>
  );
}

async function ReportsView({ code, sprint }: { code: Promise<string>; sprint: Promise<string | null> }) {
  await requireUser();
  const projectCode = decodeURIComponent(await code);
  const report = await getSprintReport(projectCode, await sprint);
  if (!report) {
    notFound();
  }
  const { current } = report;
  const completedCount = report.velocity.filter((bar) => !bar.inProgress).length;
  const lastCompleted = report.velocity.filter((bar) => !bar.inProgress).at(-1) ?? null;
  const inProgress = report.velocity.find((bar) => bar.inProgress) ?? null;
  const shareOf = (bar: { committed: number | null; completed: number }) =>
    bar.committed ? `${Math.round((bar.completed / bar.committed) * 100)}% of ${bar.committed}` : undefined;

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
        <>
          <SprintDashboard panel={current} projectCode={projectCode} />
        </>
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
            : `Points completed per sprint. The average covers the last ${completedCount} completed ${
                completedCount === 1 ? 'sprint' : 'sprints'
              }; a sprint in progress shows its points so far.`
        }
      >
        {report.velocity.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-700">Velocity appears once a sprint has started.</p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
              <StatTile
                label="Average velocity"
                value={report.averageVelocity ?? '—'}
                unit={report.averageVelocity === null ? undefined : 'pts / sprint'}
                icon="trend"
                tone="brand"
                hint="Average points completed over the completed sprints shown"
              />
              <StatTile
                label={lastCompleted ? `Last completed · ${lastCompleted.name}` : 'Last completed'}
                value={lastCompleted?.completed ?? '—'}
                unit={lastCompleted ? (shareOf(lastCompleted) ?? 'pts') : undefined}
                icon="check"
                tone="sky"
                hint="Points done in the most recent completed sprint, and the share of its commitment"
              />
              {inProgress && (
                <StatTile
                  label={`In progress · ${inProgress.name}`}
                  value={inProgress.completed}
                  unit={shareOf(inProgress) ?? 'pts'}
                  icon="play"
                  hint="Points done so far in the active sprint, and the share of its commitment"
                />
              )}
            </dl>
            <div className="mt-5">
              <VelocityChart
                data={report.velocity.map(({ name, committed, completed, inProgress: active }) => ({
                  name,
                  committed,
                  completed,
                  inProgress: active,
                }))}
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
