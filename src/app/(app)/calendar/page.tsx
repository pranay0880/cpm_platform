import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canRemoveLeave } from '@/lib/auth/permissions';
import {
  getCalendarEvents,
  type CalendarEvent,
  type CalendarEventKind,
  type CalendarScope,
} from '@/lib/services/calendar';
import { listCreditProjects } from '@/lib/services/credits';
import { companyToday } from '@/lib/sprints/next';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { TaskSidePanel } from '@/components/board/task-side-panel';
import { TaskDetail } from '@/components/tasks/task-detail';
import { LeaveForm } from '@/components/calendar/leave-form';
import { ConfirmAction } from '@/components/ui/confirm-action';
import { listActivePeople } from '@/lib/authx/directory';
import { describeLeave } from '@/lib/services/leave';
import { formatDueDate } from '@/lib/tasks/due-date';
import { addLeaveAction, removeLeaveAction } from './actions';

export const metadata: Metadata = { title: 'Calendar' };

const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const MONTH = /^(\d{4})-(\d{2})$/;
const TASK_CODE = /^P\d+-\d{4,}$/i;
/** Items shown in a day cell before "+ n more". */
const CELL_LIMIT = 3;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_MS = 24 * 60 * 60 * 1000;

const KIND_LABELS: Record<CalendarEventKind, string> = {
  due: 'Due',
  sprint_start: 'Sprint starts',
  sprint_end: 'Sprint ends',
  release: 'Release',
  deadline: 'Project deadline',
  leave: 'On leave',
};
const KIND_STYLES: Record<CalendarEventKind, string> = {
  due: 'bg-white border-zinc-200 text-zinc-900',
  sprint_start: 'bg-brand-50 border-brand-200 text-brand-900',
  sprint_end: 'bg-brand-100 border-brand-300 text-brand-900',
  release: 'bg-teal-50 border-teal-200 text-teal-900',
  deadline: 'bg-amber-50 border-amber-300 text-amber-950',
  leave: 'bg-green-50 border-green-200 text-green-900',
};
/** A shape per kind, so kinds differ by more than colour. */
const KIND_MARKS: Record<Exclude<CalendarEventKind, 'due'>, string> = {
  sprint_start: '▶',
  sprint_end: '■',
  release: '◆',
  deadline: '⚑',
  leave: '◐',
};

const monthTitle = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const agendaDay = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

type Props = PageProps<'/calendar'>;

export default function CalendarPage({ searchParams }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-4 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading calendar…</p>}>
        <CalendarView searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <CalendarTaskPanel searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** The ticket chosen on the calendar (?task=P1-0004), in the side panel. */
async function CalendarTaskPanel({ searchParams }: { searchParams: Props['searchParams'] }) {
  const value = (await searchParams).task;
  const taskCode = typeof value === 'string' ? value.toUpperCase() : null;
  if (!taskCode || !TASK_CODE.test(taskCode)) {
    return null;
  }
  return (
    <TaskSidePanel taskCode={taskCode}>
      <Suspense key={taskCode} fallback={<p className="text-sm text-zinc-600">Loading {taskCode}…</p>}>
        <TaskDetail code={Promise.resolve(taskCode)} variant="panel" />
      </Suspense>
    </TaskSidePanel>
  );
}

async function CalendarView({ searchParams }: { searchParams: Props['searchParams'] }) {
  const user = await requireUser();
  const query = await searchParams;
  const today = companyToday(new Date(), APP_TIME_ZONE);
  const match = typeof query.month === 'string' ? MONTH.exec(query.month) : null;
  const monthStart = match
    ? new Date(Date.UTC(Number(match[1]), Math.min(11, Math.max(0, Number(match[2]) - 1)), 1))
    : new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const scope: CalendarScope = query.scope === 'all' ? 'all' : 'mine';
  const projects = await listCreditProjects();
  const project = projects.find((item) => item.code === query.project) ?? null;
  const openTask = typeof query.task === 'string' ? query.task.toUpperCase() : null;

  // The grid: Monday on or before the 1st to Sunday on or after the last day.
  const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
  const gridStart = new Date(monthStart.getTime() - ((monthStart.getUTCDay() + 6) % 7) * DAY_MS);
  const gridEnd = new Date(monthEnd.getTime() + ((7 - monthEnd.getUTCDay()) % 7) * DAY_MS);
  const days: Date[] = [];
  for (let at = gridStart.getTime(); at <= gridEnd.getTime(); at += DAY_MS) {
    days.push(new Date(at));
  }

  const [{ events, leaves }, people] = await Promise.all([
    getCalendarEvents({
      from: gridStart,
      to: gridEnd,
      scope,
      userId: user.id,
      projectId: project?.id ?? null,
    }),
    listActivePeople(),
  ]);
  const byDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    byDay.set(event.day, [...(byDay.get(event.day) ?? []), event]);
  }

  const monthParam = (date: Date) => date.toISOString().slice(0, 7);
  const hrefFor = (next: {
    month?: string | null;
    scope?: CalendarScope;
    project?: string | null;
    task?: string | null;
  }) => {
    const params = new URLSearchParams();
    const month = next.month === undefined ? monthParam(monthStart) : next.month;
    const s = next.scope ?? scope;
    const code = next.project === undefined ? project?.code : next.project;
    if (month && month !== monthParam(today)) params.set('month', month);
    if (s === 'all') params.set('scope', 'all');
    if (code) params.set('project', code);
    if (next.task) params.set('task', next.task);
    const text = params.toString();
    return text ? `/calendar?${text}` : '/calendar';
  };
  const previous = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - 1, 1));
  const following = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1));
  const todayKey = today.toISOString().slice(0, 10);
  const isOverdue = (event: CalendarEvent) => event.kind === 'due' && !event.done && event.day < todayKey;
  const monthEvents = events.filter((event) => event.day.slice(0, 7) === monthParam(monthStart));
  const overdueCount = monthEvents.filter(isOverdue).length;
  const monthLeaves = leaves.filter(
    (leave) => leave.start.getTime() <= monthEnd.getTime() && leave.end.getTime() >= monthStart.getTime(),
  );

  const eventLink = (event: CalendarEvent, compact: boolean) => {
    if (event.kind === 'leave') {
      return (
        <a
          href={event.href}
          title={`${KIND_LABELS.leave}: ${event.title}`}
          className={`flex min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 text-xs hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${KIND_STYLES.leave}`}
        >
          <span aria-hidden="true">{KIND_MARKS.leave}</span>
          <span className="truncate">
            <span className="sr-only">{KIND_LABELS.leave}: </span>
            {event.title}
          </span>
        </a>
      );
    }
    const overdue = isOverdue(event);
    const label =
      event.kind === 'due' ? `${event.taskCode} ${event.title}` : `${KIND_LABELS[event.kind]}: ${event.title}`;
    const href = event.taskCode ? hrefFor({ task: event.taskCode }) : event.href;
    return (
      <Link
        href={href}
        scroll={false}
        aria-current={event.taskCode && event.taskCode === openTask ? 'true' : undefined}
        title={`${label} · ${event.projectName}${overdue ? ' · overdue' : ''}${event.done ? ' · done' : ''}${
          event.assigneeOnLeave ? ' · assignee on leave that day' : ''
        }`}
        className={`flex min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 text-xs hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
          overdue ? 'border-red-300 bg-red-50 text-red-900' : KIND_STYLES[event.kind]
        } ${event.taskCode === openTask ? 'ring-2 ring-brand-600' : ''}`}
      >
        {event.kind === 'due' && event.taskType ? (
          <TaskTypeIcon type={event.taskType} />
        ) : (
          <span aria-hidden="true">{KIND_MARKS[event.kind as Exclude<CalendarEventKind, 'due'>]}</span>
        )}
        <span className={`truncate ${event.done ? 'line-through opacity-70' : ''}`}>
          {compact && event.kind === 'due' ? event.taskCode : label}
          {compact && event.kind === 'due' && <span className="ml-1">{event.title}</span>}
        </span>
        <span className="sr-only">
          {`, ${event.projectName}`}
          {overdue ? ', overdue' : ''}
          {event.done ? ', done' : ''}
          {event.assigneeOnLeave ? ', assignee on leave that day' : ''}
        </span>
        {event.assigneeOnLeave && !event.done && (
          <span aria-hidden="true" className="ml-auto shrink-0 font-semibold text-amber-800">
            ⚠
          </span>
        )}
      </Link>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Calendar</h1>
          <p className="mt-0.5 text-sm text-zinc-700">
            Due dates, sprints, releases, project deadlines and leave.
            {overdueCount > 0 && (
              <span className="ml-1 font-semibold text-red-800">
                {overdueCount} overdue {overdueCount === 1 ? 'ticket' : 'tickets'} this month.
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <nav aria-label="Whose work">
            <ul className="flex gap-1">
              {(['mine', 'all'] as const).map((value) => (
                <li key={value}>
                  <Link
                    href={hrefFor({ scope: value })}
                    aria-current={value === scope ? 'page' : undefined}
                    className={`inline-block rounded-full px-3 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                      value === scope
                        ? 'bg-brand-700 font-semibold text-white'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    {value === 'mine' ? 'My work' : 'Everyone'}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <form action="/calendar" className="flex items-center gap-2">
            {monthParam(monthStart) !== monthParam(today) && (
              <input type="hidden" name="month" value={monthParam(monthStart)} />
            )}
            {scope === 'all' && <input type="hidden" name="scope" value="all" />}
            <label htmlFor="calendar-project" className="text-sm text-zinc-800">
              Project
            </label>
            <select
              id="calendar-project"
              name="project"
              defaultValue={project?.code ?? ''}
              className="rounded-md border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
            >
              <option value="">All projects</option>
              {projects.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Show
            </button>
          </form>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link
          href={hrefFor({ month: monthParam(previous) })}
          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-sm text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <span aria-hidden="true">‹ </span>Previous<span className="sr-only"> month</span>
        </Link>
        <Link
          href={hrefFor({ month: null })}
          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-sm text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          Today
        </Link>
        <Link
          href={hrefFor({ month: monthParam(following) })}
          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-sm text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          Next<span className="sr-only"> month</span>
          <span aria-hidden="true"> ›</span>
        </Link>
        <h2 className="ml-2 text-lg font-semibold text-zinc-900" aria-live="polite">
          {monthTitle.format(monthStart)}
        </h2>
      </div>

      <ul className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-700" aria-label="Legend">
        <li className="flex items-center gap-1">
          <span className="inline-block size-3 rounded border border-zinc-300 bg-white" aria-hidden="true" /> Ticket due
        </li>
        <li className="flex items-center gap-1">
          <span className="inline-block size-3 rounded border border-red-300 bg-red-50" aria-hidden="true" /> Overdue
        </li>
        <li>
          <span aria-hidden="true">▶ </span>Sprint starts
        </li>
        <li>
          <span aria-hidden="true">■ </span>Sprint ends
        </li>
        <li>
          <span aria-hidden="true">◆ </span>Release
        </li>
        <li>
          <span aria-hidden="true">⚑ </span>Project deadline
        </li>
        <li className="flex items-center gap-1">
          <span
            className="inline-flex size-3.5 items-center justify-center rounded border border-green-200 bg-green-50 text-[9px] text-green-900"
            aria-hidden="true"
          >
            ◐
          </span>{' '}
          On leave
        </li>
        <li>
          <span aria-hidden="true" className="font-semibold text-amber-800">
            ⚠{' '}
          </span>
          Due while the assignee is on leave
        </li>
      </ul>

      {/* Month grid (tablet and up). */}
      <table className="mt-3 hidden w-full table-fixed border-collapse md:table">
        <caption className="sr-only">
          {monthTitle.format(monthStart)}, {scope === 'mine' ? 'my work' : 'everyone'}
          {project ? `, ${project.name}` : ''}
        </caption>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" className="pb-1 text-left text-xs font-semibold text-zinc-600">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: days.length / 7 }, (_, week) => (
            <tr key={week}>
              {days.slice(week * 7, week * 7 + 7).map((day) => {
                const key = day.toISOString().slice(0, 10);
                const inMonth = day.getUTCMonth() === monthStart.getUTCMonth();
                const isToday = key === todayKey;
                const dayEvents = byDay.get(key) ?? [];
                const shown = dayEvents.slice(0, CELL_LIMIT);
                const hidden = dayEvents.slice(CELL_LIMIT);
                return (
                  <td
                    key={key}
                    aria-current={isToday ? 'date' : undefined}
                    className={`h-28 border border-zinc-200 p-1 align-top ${inMonth ? 'bg-white' : 'bg-zinc-50'} ${
                      isToday ? 'outline outline-2 -outline-offset-2 outline-brand-600' : ''
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        isToday ? 'text-brand-800' : inMonth ? 'text-zinc-800' : 'text-zinc-500'
                      }`}
                    >
                      {day.getUTCDate()}
                      {isToday && <span className="ml-1 font-normal">Today</span>}
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {shown.map((event) => (
                        <li key={event.id}>{eventLink(event, true)}</li>
                      ))}
                    </ul>
                    {hidden.length > 0 && (
                      <details className="mt-0.5">
                        <summary className="cursor-pointer text-xs font-medium text-brand-800">
                          + {hidden.length} more
                        </summary>
                        <ul className="mt-0.5 space-y-0.5">
                          {hidden.map((event) => (
                            <li key={event.id}>{eventLink(event, true)}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Agenda (phones): only days with something on them. */}
      <div className="mt-3 md:hidden">
        {monthEvents.length === 0 ? (
          <p className="rounded-md bg-zinc-50 px-4 py-3 text-sm text-zinc-800">Nothing dated this month.</p>
        ) : (
          <ol className="space-y-3">
            {[...new Set(monthEvents.map((event) => event.day))].map((key) => (
              <li key={key}>
                <h3 className={`text-sm font-semibold ${key === todayKey ? 'text-brand-800' : 'text-zinc-900'}`}>
                  {agendaDay.format(new Date(`${key}T00:00:00Z`))}
                  {key === todayKey && ' · Today'}
                </h3>
                <ul className="mt-1 space-y-1">
                  {(byDay.get(key) ?? []).map((event) => (
                    <li key={event.id}>{eventLink(event, false)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>

      {events.length === 0 && (
        <p className="mt-3 hidden rounded-md bg-zinc-50 px-4 py-3 text-sm text-zinc-800 md:block">
          Nothing dated {scope === 'mine' ? 'for you ' : ''}this month. Give tickets a due date, or set sprint, release
          and project dates, and they appear here.
        </p>
      )}

      <section aria-labelledby="leave-heading" className="mt-8">
        <h2 id="leave-heading" className="text-base font-semibold text-zinc-900">
          Leave in {monthTitle.format(monthStart)}
        </h2>
        <p className="mt-0.5 text-sm text-zinc-700">
          For planning only: formal leave still goes through HR. Anyone can add leave for anyone; it can be removed by
          the person on leave, whoever added it, or a Manager.
        </p>
        <details className="mt-3 rounded-md border border-zinc-200 px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-brand-800">Add leave</summary>
          <LeaveForm
            people={people.map((person) => ({ id: person.id, name: person.name }))}
            defaultPersonId={user.id}
            action={addLeaveAction}
          />
        </details>
        {monthLeaves.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-700">
            No leave {scope === 'mine' || project ? 'for these people ' : ''}this month.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-100 rounded-md border border-zinc-200">
            {monthLeaves.map((leave) => {
              const single = leave.start.getTime() === leave.end.getTime();
              return (
                <li
                  key={leave.id}
                  id={`leave-${leave.id}`}
                  className="flex scroll-mt-20 flex-wrap items-start justify-between gap-3 px-4 py-3 target:bg-green-50"
                >
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-zinc-900">
                      <span aria-hidden="true" className="text-green-800">
                        {KIND_MARKS.leave}{' '}
                      </span>
                      <Link href={`/people/${leave.personId}`} className="hover:underline">
                        {leave.personName}
                      </Link>
                      <span className="font-normal text-zinc-800">
                        {' · '}
                        {single
                          ? formatDueDate(leave.start)
                          : `${formatDueDate(leave.start)} – ${formatDueDate(leave.end)}`}
                      </span>
                    </p>
                    <p className="text-zinc-700">{describeLeave(leave)}</p>
                    <p className="text-xs text-zinc-600">Added by {leave.createdByName}</p>
                  </div>
                  {canRemoveLeave(user, leave) && (
                    <ConfirmAction
                      label="Remove"
                      confirmText={`Remove ${leave.personName}’s leave? This can’t be undone, but you can add it again.`}
                      confirmLabel="Remove leave"
                      action={removeLeaveAction.bind(null, leave.id)}
                      tone="danger"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
