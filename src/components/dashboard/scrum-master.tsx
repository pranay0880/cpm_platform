import Link from 'next/link';
import { io } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { getScrumDashboard, type SprintHealth } from '@/lib/services/scrum-dashboard';
import type { SprintTimeLeft } from '@/lib/sprints/time-left';
import { Panel } from '@/components/dashboard/panel';
import { SprintPicker } from '@/components/dashboard/sprint-picker';
import { Avatar } from '@/components/people/avatar';
import { BurndownChart } from '@/components/reports/charts';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { pts } from '@/components/people/progress';
import { sprintHealth } from '@/lib/sprints/health';
import { SprintHealthBadge, StatTile } from '@/components/reports/stat-tile';
import { BurndownTable, CompletionBar } from '@/components/reports/sprint-details';
import { BarLegend, SegmentedBar } from '@/components/reports/bars';

const TONE: Record<SprintTimeLeft['tone'], string> = {
  neutral: 'bg-zinc-100 text-zinc-800',
  soon: 'bg-amber-100 text-amber-900',
  overdue: 'bg-red-100 text-red-800',
  done: 'bg-green-100 text-green-800',
};
const DAY_MS = 24 * 60 * 60 * 1000;

function SprintCard({ sprint }: { sprint: SprintHealth }) {
  const total = sprint.completedPoints + sprint.remainingPoints;
  const health = sprintHealth({
    state: 'active',
    burndown: sprint.burndown ?? [],
    startPoints: sprint.burndown?.[0]?.remaining ?? sprint.committedPoints ?? total,
    remainingPoints: sprint.remainingPoints,
    overdue: sprint.timeLeft?.tone === 'overdue',
  });
  return (
    <article className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-zinc-900">
          <Link
            href={`/projects/${sprint.projectCode}/board?sprint=${sprint.sprintId}`}
            className="text-brand-800 hover:underline"
          >
            {sprint.projectCode} · {sprint.sprintName}
          </Link>
        </h3>
        {sprint.timeLeft && (
          <span
            title={sprint.timeLeft.title}
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[sprint.timeLeft.tone]}`}
          >
            {sprint.timeLeft.label}
          </span>
        )}
      </div>
      {sprint.goal && <p className="mt-1 text-xs text-zinc-600">Goal: {sprint.goal}</p>}
      <div className="mt-3">
        <SprintHealthBadge health={health} showDetail />
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <StatTile
          label="Items done"
          value={sprint.items.done}
          unit={`of ${sprint.items.total}`}
          icon="check"
          tone="brand"
          share={sprint.items.total > 0 ? sprint.items.done / sprint.items.total : 0}
          hint="Items moved to Done. Open the board"
          href={`/projects/${sprint.projectCode}/board?sprint=${sprint.sprintId}`}
        />
        <StatTile
          label="In progress"
          value={sprint.items.inProgress}
          unit="items"
          icon="play"
          tone="sky"
          share={sprint.items.total > 0 ? sprint.items.inProgress / sprint.items.total : 0}
          hint="Items being worked on now"
        />
        <StatTile
          label="Committed"
          value={sprint.committedPoints ?? '—'}
          unit={sprint.committedPoints === null ? undefined : 'pts'}
          icon="flag"
          hint="Points committed when the sprint started"
        />
        <StatTile
          label="Added after start"
          value={sprint.addedPoints}
          unit="pts"
          icon="plus"
          tone={sprint.addedPoints > 0 ? 'amber' : 'neutral'}
          hint={sprint.addedPoints > 0 ? 'Scope grew' : 'No scope change'}
        />
      </dl>

      <CompletionBar
        panel={{
          name: sprint.sprintName,
          completedPoints: sprint.completedPoints,
          remainingPoints: sprint.remainingPoints,
        }}
      />

      {sprint.burndown && sprint.burndown.length > 1 && (
        <>
          <div className="mt-5 rounded-xl border border-zinc-200/70 bg-white p-4 shadow-tile">
            <h4 className="text-sm font-semibold text-zinc-900">Burndown</h4>
            <p className="mt-0.5 text-xs text-zinc-600">Points left each day against the ideal line to zero.</p>
            <div className="mt-3">
              <BurndownChart
                data={sprint.burndown.map(({ label, remaining, ideal }) => ({ label, remaining, ideal }))}
                summary={`Burndown for ${sprint.sprintName}: ${pts(sprint.remainingPoints)} remaining.`}
              />
            </div>
          </div>
          <BurndownTable panel={{ name: sprint.sprintName, burndown: sprint.burndown }} />
        </>
      )}
    </article>
  );
}

/** Sprint health, ready to close and team load: shown only to Scrum Masters. */
export async function ScrumMasterPanels() {
  const user = await requireUser();
  if (user.role !== 'scrum_master') {
    return null;
  }
  await io();
  const now = new Date();
  const data = await getScrumDashboard(user.id, now);
  if (data.noProjects) {
    return (
      <Panel id="sprint-health" title="Sprint health" className="lg:col-span-2">
        <p className="px-5 pb-5 text-sm text-zinc-700">
          You aren’t Scrum Master of any project yet. A Manager adds you in a project’s Settings tab; its sprints, team
          load and items ready to close then show here.
        </p>
      </Panel>
    );
  }

  return (
    <>
      {/* Sprint health and team load side by side, stretched to the same height. */}
      <div className="grid grid-cols-1 gap-6 lg:col-span-2 lg:grid-cols-2">
        <Panel id="sprint-health" title="Sprint health" className="h-full">
          <div className="px-5 pb-5">
            {data.sprints.length === 0 ? (
              <p className="py-2 text-sm text-zinc-700">No active sprints. Start one from a project’s Backlog.</p>
            ) : (
              <SprintPicker
                options={data.sprints.map((sprint) => ({
                  id: sprint.sprintId,
                  label: `${sprint.projectCode} · ${sprint.sprintName}${sprint.timeLeft ? ` (${sprint.timeLeft.label})` : ''}`,
                }))}
              >
                {data.sprints.map((sprint) => (
                  <SprintCard key={sprint.sprintId} sprint={sprint} />
                ))}
              </SprintPicker>
            )}
          </div>
        </Panel>
        <Panel id="team-load" title="Team load in sprint" className="h-full">
          {data.teamLoad.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-zinc-700">No work in active sprints.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Story points per person in active sprints, most open points first</caption>
              <thead>
                <tr className="border-y border-zinc-200 text-left text-xs font-semibold text-zinc-600">
                  <th scope="col" className="px-5 py-2">
                    Person
                  </th>
                  <th scope="col" className="px-2 py-2 text-right">
                    Items
                  </th>
                  <th scope="col" className="px-2 py-2 text-right">
                    In progress
                  </th>
                  <th scope="col" className="w-2/5 px-5 py-2">
                    Points <span className="font-normal">(done / open)</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const max = Math.max(...data.teamLoad.map((row) => row.openPoints + row.donePoints), 1);
                  return data.teamLoad.map((row) => {
                    return (
                      <tr
                        key={`${row.person?.id ?? 'none'}:${row.projectCode}:${row.sprintName}`}
                        className="border-b border-zinc-200 last:border-b-0"
                      >
                        <td className="px-5 py-2.5">
                          <div className="flex items-center gap-2">
                            {row.person ? (
                              <>
                                <Avatar userId={row.person.id} name={row.person.name} avatar={row.person.avatar} />
                                <Link href={`/people/${row.person.id}`} className="text-zinc-900 hover:underline">
                                  {row.person.name}
                                </Link>
                              </>
                            ) : (
                              <span className="text-zinc-600">Unassigned</span>
                            )}
                          </div>
                          {data.sprints.length > 1 && (
                            <p className="mt-0.5 text-xs text-zinc-600">
                              {row.projectCode} · {row.sprintName}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-zinc-800">{row.items}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-zinc-800">{row.inProgress}</td>
                        <td className="px-5 py-2.5">
                          <div className="flex items-center gap-2">
                            <SegmentedBar
                              className="flex-1"
                              total={max}
                              label={`${row.person?.name ?? 'Unassigned'}: ${row.donePoints} points done, ${row.openPoints} open`}
                              segments={[
                                { label: 'Done', value: row.donePoints, tone: 'done' },
                                { label: 'Open', value: row.openPoints, tone: 'progress' },
                              ]}
                            />
                            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-zinc-800">
                              {row.donePoints} / {row.openPoints}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          )}
          {data.teamLoad.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 px-5 py-2">
              <BarLegend
                showValues={false}
                segments={[
                  { label: 'Done points', value: 0, tone: 'done' },
                  { label: 'Open points', value: 0, tone: 'progress' },
                ]}
              />
              <span className="text-xs text-zinc-600">Bars are scaled to the busiest person.</span>
            </div>
          )}
        </Panel>
      </div>

      <Panel id="ready-to-close" title={`Ready to close${data.readyTotal ? ` (${data.readyTotal})` : ''}`}>
        {data.readyToClose.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-zinc-700">
            Nothing waiting. Items appear here when all their sub-tasks are done.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200 border-t border-zinc-200">
            {data.readyToClose.map((item) => {
              const days = Math.floor((now.getTime() - item.readySince.getTime()) / DAY_MS);
              return (
                <li key={item.taskCode} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <TaskTypeIcon type={item.type} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/tasks/${item.taskCode}`} className="block truncate text-brand-800 hover:underline">
                      <span className="mr-2 text-zinc-700">{item.taskCode}</span>
                      {item.title}
                    </Link>
                    <p className="text-xs text-zinc-600">
                      {item.subtasks} {item.subtasks === 1 ? 'sub-task' : 'sub-tasks'} done
                      {item.storyPoints !== null && ` · ${pts(item.storyPoints)}`}
                      {' · '}
                      <span className={days >= 2 ? 'font-semibold text-amber-800' : ''}>
                        {days === 0 ? 'ready today' : `waiting ${days} ${days === 1 ? 'day' : 'days'}`}
                      </span>
                    </p>
                  </div>
                  {item.assignee && (
                    <span title={item.assignee.name}>
                      <Avatar userId={item.assignee.id} name={item.assignee.name} avatar={item.assignee.avatar} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {data.readyTotal > data.readyToClose.length && (
          <p className="border-t border-zinc-200 px-5 py-2.5 text-xs text-zinc-600">
            Showing the {data.readyToClose.length} waiting longest of {data.readyTotal}.
          </p>
        )}
      </Panel>
    </>
  );
}
