import type { ReactNode } from 'react';
import Link from 'next/link';
import { io } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { getManagerDashboard, type DueRow, type Health, type ReleaseRow } from '@/lib/services/manager-dashboard';
import type { SprintTimeLeft } from '@/lib/sprints/time-left';
import { formatDate } from '@/lib/format';
import { Panel } from '@/components/dashboard/panel';
import { Avatar } from '@/components/people/avatar';
import { ExpectedMarkerKey, ProgressMeter } from '@/components/reports/bars';
import { ProgressLineChart } from '@/components/reports/charts';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { items, pts, Stat } from '@/components/people/progress';

const HEALTH: Record<Health, { dot: string; label: string }> = {
  green: { dot: 'bg-green-600', label: 'On track' },
  amber: { dot: 'bg-amber-500', label: 'Needs attention' },
  red: { dot: 'bg-red-600', label: 'At risk' },
  none: { dot: 'bg-zinc-300', label: 'No active sprint' },
};
const TONE: Record<SprintTimeLeft['tone'], string> = {
  neutral: 'bg-zinc-100 text-zinc-800',
  soon: 'bg-amber-100 text-amber-900',
  overdue: 'bg-red-100 text-red-800',
  done: 'bg-green-100 text-green-800',
};
const RELEASE_STATUS: Record<ReleaseRow['status'], { label: string; className: string }> = {
  overdue: { label: 'Overdue', className: 'bg-red-100 text-red-800' },
  at_risk: { label: 'At risk', className: 'bg-amber-100 text-amber-900' },
  on_track: { label: 'On track', className: 'bg-green-100 text-green-800' },
  no_dates: { label: 'No date', className: 'bg-zinc-100 text-zinc-700' },
};
const th = 'px-2 py-2 text-left text-xs font-semibold text-zinc-600';
const empty = 'px-5 pb-5 text-sm text-zinc-700';

/** For modules the app doesn't have yet: says what is missing instead of showing invented figures. */
function NotSetUp({ children }: { children: ReactNode }) {
  return (
    <div className="mx-5 mb-5 rounded-md border border-dashed border-zinc-300 px-4 py-4 text-sm text-zinc-700">
      {children}
    </div>
  );
}

function DueList({ rows, kind }: { rows: DueRow[]; kind: 'overdue' | 'at_risk' }) {
  return (
    <ul className="divide-y divide-zinc-100">
      {rows.map((row) => (
        <li key={row.taskCode} className="flex items-center gap-3 px-5 py-2 text-sm">
          <TaskTypeIcon type={row.type} />
          <Link href={`/tasks/${row.taskCode}`} className="min-w-0 flex-1 truncate text-brand-800 hover:underline">
            <span className="mr-1.5 text-zinc-700">{row.taskCode}</span>
            {row.title}
          </Link>
          <span
            className={`shrink-0 text-xs font-semibold ${kind === 'overdue' ? 'text-red-800' : 'text-amber-800'}`}
            title={`Due ${formatDate(row.dueDate)}`}
          >
            {row.daysLeft < 0 ? `${-row.daysLeft}d late` : row.daysLeft === 0 ? 'Due today' : `Due in ${row.daysLeft}d`}
          </span>
          {row.assignee ? (
            <span title={row.assignee.name}>
              <Avatar userId={row.assignee.id} name={row.assignee.name} avatar={row.assignee.avatar} />
            </span>
          ) : (
            <span className="w-6 shrink-0 text-center text-xs text-zinc-500" title="Unassigned">
              —
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The Manager dashboard: shown only to Managers, across every active project. */
export async function ManagerPanels() {
  const user = await requireUser();
  if (user.role !== 'manager') {
    return null;
  }
  await io();
  const data = await getManagerDashboard(new Date());

  return (
    <>
      {/* Portfolio overview */}
      <div className="lg:col-span-2">
        <Panel id="portfolio" title="Portfolio overview">
          {data.portfolio.length === 0 ? (
            <p className={empty}>No active projects.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">Every active project with its sprint progress and health</caption>
                <thead>
                  <tr className="border-y border-zinc-200">
                    <th scope="col" className={`${th} pl-5`}>
                      Project
                    </th>
                    <th scope="col" className={th}>
                      Active sprint
                    </th>
                    <th scope="col" className={`${th} w-1/4`}>
                      Done <span className="font-normal">(tick = expected by now)</span>
                    </th>
                    <th scope="col" className={`${th} text-right`}>
                      Open
                    </th>
                    <th scope="col" className={`${th} text-right`}>
                      Overdue
                    </th>
                    <th scope="col" className={`${th} text-right`}>
                      Velocity
                    </th>
                    <th scope="col" className={`${th} pr-5`}>
                      Health
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.portfolio.map((row) => (
                    <tr key={row.projectCode} className="border-b border-zinc-100 last:border-b-0">
                      <td className="py-2.5 pl-5 pr-2">
                        <Link
                          href={`/projects/${row.projectCode}`}
                          className="font-medium text-brand-800 hover:underline"
                        >
                          {row.name}
                        </Link>
                        <span className="ml-1.5 text-xs text-zinc-600">{row.projectCode}</span>
                      </td>
                      <td className="px-2 py-2.5">
                        {row.sprint ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/projects/${row.projectCode}/board?sprint=${row.sprint.id}`}
                              className="text-zinc-900 hover:underline"
                            >
                              {row.sprint.name}
                            </Link>
                            {row.sprint.timeLeft && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[row.sprint.timeLeft.tone]}`}
                              >
                                {row.sprint.timeLeft.label}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        {row.sprint ? (
                          <div className="min-w-36">
                            <ProgressMeter
                              size="sm"
                              percent={row.sprint.percentDone}
                              expected={row.sprint.expectedPercent}
                              label={`${row.name} sprint done`}
                              showStatus
                            />
                          </div>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{row.openItems}</td>
                      <td
                        className={`px-2 py-2.5 text-right tabular-nums ${row.overdueItems > 0 ? 'font-semibold text-red-800' : ''}`}
                      >
                        {row.overdueItems}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        {row.velocity === null ? '—' : pts(row.velocity)}
                      </td>
                      <td className="py-2.5 pl-2 pr-5">
                        <span className="flex items-center gap-2" title={HEALTH[row.health].label}>
                          <span
                            aria-hidden="true"
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${HEALTH[row.health].dot}`}
                          />
                          <span className="text-xs text-zinc-800">
                            <span className="sr-only">{HEALTH[row.health].label}: </span>
                            {row.healthReason}
                          </span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-zinc-200 px-5 py-2">
                <ExpectedMarkerKey />
              </div>
            </div>
          )}
        </Panel>
      </div>

      {/* Release timeline */}
      <Panel id="release-timeline" title="Release timeline">
        {data.releases.length === 0 ? (
          <p className={empty}>No upcoming releases.</p>
        ) : (
          <>
            <div className="px-5 pb-2">
              <ExpectedMarkerKey />
            </div>
            <ol className="divide-y divide-zinc-100 border-t border-zinc-200">
              {data.releases.map((release) => (
                <li key={`${release.projectCode}-${release.number}`} className="px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/projects/${release.projectCode}/releases/${release.number}`}
                      className="font-medium text-brand-800 hover:underline"
                    >
                      {release.projectCode} · R{release.number} {release.name}
                    </Link>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${RELEASE_STATUS[release.status].className}`}
                    >
                      {RELEASE_STATUS[release.status].label}
                    </span>
                    <span className="ml-auto text-xs text-zinc-600">
                      {release.targetDate ? formatDate(release.targetDate) : 'No release date'}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressMeter
                      percent={release.percentDone}
                      expected={release.expectedPercent}
                      caption={`of ${items(release.items)}`}
                      label={`${release.name} done`}
                      showStatus
                    />
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </Panel>

      {/* Workload by person */}
      <Panel id="workload" title="Workload by person">
        {data.workload.length === 0 ? (
          <p className={empty}>Nobody has open work.</p>
        ) : (
          <>
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Open work per person across all projects, most points first</caption>
              <thead>
                <tr className="border-y border-zinc-200">
                  <th scope="col" className={`${th} pl-5`}>
                    Person
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    Open items
                  </th>
                  <th scope="col" className={`${th} text-right`}>
                    In progress
                  </th>
                  <th scope="col" className={`${th} pr-5 text-right`}>
                    Open points
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.workload.map((row) => (
                  <tr key={row.person.id} className="border-b border-zinc-100 last:border-b-0">
                    <td className="py-2 pl-5 pr-2">
                      <div className="flex items-center gap-2">
                        <Avatar userId={row.person.id} name={row.person.name} avatar={row.person.avatar} />
                        <div className="min-w-0">
                          <Link href={`/people/${row.person.id}`} className="text-zinc-900 hover:underline">
                            {row.person.name}
                          </Link>
                          <p className="text-xs text-zinc-600">{row.projects.join(', ')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{row.openItems}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{row.inProgress}</td>
                    <td className="py-2 pl-2 pr-5 text-right tabular-nums">
                      {row.overloaded ? (
                        <span
                          className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800"
                          title={`Over ${data.overloadThreshold} open points`}
                        >
                          {row.openPoints} · overloaded
                        </span>
                      ) : (
                        row.openPoints
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-zinc-200 px-5 py-2 text-xs text-zinc-600">
              Overloaded means {data.overloadThreshold}+ open points (1.5× the average, at least 13).
            </p>
          </>
        )}
        {data.withoutWork.length > 0 && (
          <div className="border-t border-zinc-200 px-5 py-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
              No open tickets ({data.withoutWork.length})
            </h3>
            <p className="mt-1 text-sm text-zinc-800">
              {data.withoutWork.map((person, index) => (
                <span key={person.id}>
                  {index > 0 && ', '}
                  <Link href={`/people/${person.id}`} className="hover:underline">
                    {person.name}
                  </Link>
                </span>
              ))}
            </p>
          </div>
        )}
      </Panel>

      {/* Grouped for reading order only; display: contents lets the masonry grid place each card on its own. */}
      <div className="contents">
        {/* Overdue and at risk */}
        <Panel id="overdue" title={`Overdue and at risk${data.overdueTotal ? ` (${data.overdueTotal} overdue)` : ''}`}>
          {data.overdue.length === 0 && data.atRisk.length === 0 && data.overdueSprints.length === 0 ? (
            <p className={empty}>Nothing overdue or due in the next 3 days.</p>
          ) : (
            <div className="border-t border-zinc-200">
              {data.overdueSprints.length > 0 && (
                <ul className="divide-y divide-zinc-100 border-b border-zinc-200 bg-red-50/50">
                  {data.overdueSprints.map((sprint) => (
                    <li key={sprint.sprintId} className="flex items-center gap-2 px-5 py-2 text-sm">
                      <span className="text-red-800">Sprint</span>
                      <Link
                        href={`/projects/${sprint.projectCode}/backlog`}
                        className="min-w-0 flex-1 truncate text-brand-800 hover:underline"
                      >
                        {sprint.projectCode} · {sprint.name}
                      </Link>
                      <span className="text-xs font-semibold text-red-800">
                        {sprint.daysLate}d past its end · complete it
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {data.overdue.length > 0 && (
                <>
                  <h3 className="px-5 pt-3 text-xs font-semibold uppercase tracking-wide text-red-800">Overdue</h3>
                  <DueList rows={data.overdue} kind="overdue" />
                </>
              )}
              {data.atRisk.length > 0 && (
                <>
                  <h3 className="px-5 pt-3 text-xs font-semibold uppercase tracking-wide text-amber-800">
                    Due in the next 3 days
                  </h3>
                  <DueList rows={data.atRisk} kind="at_risk" />
                </>
              )}
            </div>
          )}
        </Panel>

        {/* Approvals waiting on me */}
        <Panel
          id="approvals"
          title={`Approvals waiting on me${data.approvals.length ? ` (${data.approvals.length})` : ''}`}
        >
          {data.approvalStatuses === 0 ? (
            <NotSetUp>
              No project has a status marked <strong>requires approval</strong>, so nothing waits for sign-off yet. Mark
              one in a project’s Settings → Workflow and approvals (for example In Review); tickets in it then appear
              here and in{' '}
              <Link href="/approvals" className="text-brand-800 underline">
                Approvals
              </Link>
              .
            </NotSetUp>
          ) : data.approvals.length === 0 ? (
            <p className={empty}>Nothing is waiting for approval.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 border-t border-zinc-200">
              {data.approvals.map((row) => (
                <li key={row.taskCode} className="flex items-center gap-3 px-5 py-2 text-sm">
                  <TaskTypeIcon type={row.type} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/tasks/${row.taskCode}`} className="block truncate text-brand-800 hover:underline">
                      <span className="mr-1.5 text-zinc-700">{row.taskCode}</span>
                      {row.title}
                    </Link>
                    <p className="text-xs text-zinc-600">
                      {row.status} · since {formatDate(row.waitingSince)}
                    </p>
                  </div>
                  {row.assignee && (
                    <span title={row.assignee.name}>
                      <Avatar userId={row.assignee.id} name={row.assignee.name} avatar={row.assignee.avatar} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Throughput trend */}
      <Panel id="throughput" title="Throughput trend (last 30 days)">
        <div className="px-5 pb-5">
          <dl className="grid grid-cols-3 gap-3">
            <Stat
              label="Completed"
              value={data.throughput.completedItems}
              note={pts(data.throughput.completedPoints)}
              icon="check"
              tone="brand"
            />
            <Stat label="Started" value={data.throughput.startedItems} icon="play" tone="sky" />
            <Stat
              label="Per week"
              value={Math.round((data.throughput.completedPoints / 30) * 7 * 10) / 10}
              note="pts"
              icon="trend"
            />
          </dl>
          <p className="mt-3 text-xs text-zinc-600">
            Running total of story points started and completed across every project, one point per day.
          </p>
          <div className="mt-2">
            <ProgressLineChart
              data={data.throughput.days}
              summary={`Throughput across all projects over the last 30 days: ${items(
                data.throughput.completedItems,
              )} completed, ${pts(data.throughput.completedPoints)}.`}
            />
          </div>
        </div>
      </Panel>

      {/* Modules that don't exist yet, stacked in one single-column card (a full-width card would block the masonry flow). */}
      <Panel id="coming-soon" title="Not built yet">
        <div className="grid gap-3 px-5 pb-5">
          <section className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-3">
            <h3 className="text-sm font-semibold text-zinc-900">Risks and issues</h3>
            <p className="mt-1 text-sm text-zinc-700">
              The risk and issue register isn’t built yet. It needs risks logged per project with a severity, owner,
              mitigation and status; this panel will then list the open high-severity ones.
            </p>
          </section>
          <section className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-3">
            <h3 className="text-sm font-semibold text-zinc-900">Budget burn</h3>
            <p className="mt-1 text-sm text-zinc-700">
              Projects don’t have budgets yet. It needs each project’s billing model (Fixed Bid or T&amp;M), budget, and
              logged effort or costs; this panel will then compare spend with plan.
            </p>
          </section>
          <section className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-3">
            <h3 className="text-sm font-semibold text-zinc-900">Resource allocation and bench</h3>
            <p className="mt-1 text-sm text-zinc-700">
              Allocation percentages per person and project aren’t recorded yet. Until then, the closest view is{' '}
              <strong>No open tickets</strong> under Workload by person
              {data.withoutWork.length > 0 ? ` (${data.withoutWork.length} people right now)` : ''}.
            </p>
          </section>
        </div>
      </Panel>
    </>
  );
}
