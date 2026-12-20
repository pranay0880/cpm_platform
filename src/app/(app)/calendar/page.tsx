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
  type SprintSpan,
} from '@/lib/services/calendar';
import { listCreditProjects } from '@/lib/services/credits';
import { companyToday } from '@/lib/sprints/next';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { TaskSidePanel } from '@/components/board/task-side-panel';
import { TaskDetail } from '@/components/tasks/task-detail';
import { LeaveForm } from '@/components/calendar/leave-form';
import { ConfirmAction } from '@/components/ui/confirm-action';
import { Avatar } from '@/components/people/avatar';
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
/** Event chips: a soft fill, a hairline border and a coloured left edge per kind. */
const KIND_STYLES: Record<CalendarEventKind, string> = {
  due: 'bg-white border-zinc-200 border-l-zinc-400 text-zinc-900',
  sprint_start: 'bg-violet-50 border-violet-100 border-l-violet-500 text-violet-950',
  sprint_end: 'bg-violet-100 border-violet-200 border-l-violet-700 text-violet-950',
  release: 'bg-teal-50 border-teal-100 border-l-teal-500 text-teal-950',
  deadline: 'bg-amber-50 border-amber-200 border-l-amber-500 text-amber-950',
  leave: 'bg-green-50 border-green-100 border-l-green-600 text-green-950',
};
const OVERDUE_STYLE = 'bg-red-50 border-red-200 border-l-red-600 text-red-950';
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

  const [{ events, sprintSpans, leaves }, people] = await Promise.all([
    getCalendarEvents({
      from: gridStart,
      to: gridEnd,
      scope,
      userId: user.id,
      projectId: project?.id ?? null,
    }),
    listActivePeople(),
  ]);
  const threadLanes = laneSprints(sprintSpans);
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
          className={`flex min-w-0 items-center gap-1.5 rounded-md border border-l-[3px] px-1.5 py-1 text-xs shadow-[0_1px_0_rgb(0_0_0/0.02)] hover:brightness-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${KIND_STYLES.leave}`}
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
        className={`flex min-w-0 items-center gap-1.5 rounded-md border border-l-[3px] px-1.5 py-1 text-xs shadow-[0_1px_0_rgb(0_0_0/0.02)] hover:brightness-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
          overdue ? OVERDUE_STYLE : KIND_STYLES[event.kind]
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

  const countOf = (kinds: CalendarEventKind[]) => monthEvents.filter((event) => kinds.includes(event.kind)).length;
  const glance: { label: string; value: number; tone: string }[] = [
    { label: 'due', value: countOf(['due']), tone: 'bg-white text-zinc-800 ring-zinc-200' },
    { label: 'overdue', value: overdueCount, tone: 'bg-red-50 text-red-900 ring-red-200' },
    {
      label: 'sprint dates',
      value: countOf(['sprint_start', 'sprint_end']),
      tone: 'bg-violet-50 text-violet-900 ring-violet-200',
    },
    { label: 'releases', value: countOf(['release']), tone: 'bg-teal-50 text-teal-900 ring-teal-200' },
    { label: 'deadlines', value: countOf(['deadline']), tone: 'bg-amber-50 text-amber-950 ring-amber-200' },
    {
      label: 'on leave',
      value: new Set(monthLeaves.map((leave) => leave.personId)).size,
      tone: 'bg-green-50 text-green-900 ring-green-200',
    },
  ];
  const navButton =
    'flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-tile hover:bg-zinc-50 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-600">Calendar</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-zinc-900" aria-live="polite">
              {monthTitle.format(monthStart)}
            </h1>
            <div className="flex items-center gap-1.5">
              <Link href={hrefFor({ month: monthParam(previous) })} className={navButton}>
                <span aria-hidden="true">‹</span>
                <span className="sr-only">Previous month</span>
              </Link>
              <Link href={hrefFor({ month: monthParam(following) })} className={navButton}>
                <span aria-hidden="true">›</span>
                <span className="sr-only">Next month</span>
              </Link>
              <Link
                href={hrefFor({ month: null })}
                aria-current={monthParam(monthStart) === monthParam(today) ? 'date' : undefined}
                className="rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-800 shadow-tile hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 aria-[current=date]:border-brand-200 aria-[current=date]:bg-brand-50 aria-[current=date]:text-brand-900"
              >
                Today
              </Link>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <nav aria-label="Whose work">
            <ul className="flex rounded-full bg-zinc-100 p-1">
              {(['mine', 'all'] as const).map((value) => (
                <li key={value}>
                  <Link
                    href={hrefFor({ scope: value })}
                    aria-current={value === scope ? 'page' : undefined}
                    className={`inline-block rounded-full px-3.5 py-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                      value === scope ? 'bg-white text-brand-900 shadow-tile' : 'text-zinc-700 hover:text-zinc-900'
                    }`}
                  >
                    {value === 'mine' ? 'My work' : 'Everyone'}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <form action="/calendar" className="flex items-center gap-1.5">
            {monthParam(monthStart) !== monthParam(today) && (
              <input type="hidden" name="month" value={monthParam(monthStart)} />
            )}
            {scope === 'all' && <input type="hidden" name="scope" value="all" />}
            <label htmlFor="calendar-project" className="sr-only">
              Project
            </label>
            <span className="relative inline-flex items-center">
              <select
                id="calendar-project"
                name="project"
                defaultValue={project?.code ?? ''}
                className="appearance-none rounded-full border border-zinc-200 bg-white py-1.5 pr-9 pl-4 text-sm text-zinc-900 shadow-tile focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <option value="">All projects</option>
                {projects.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
              <svg
                aria-hidden="true"
                width="12"
                height="12"
                viewBox="0 0 12 12"
                className="pointer-events-none absolute right-3.5 text-zinc-500"
              >
                <path
                  d="M3 4.5 6 7.5l3-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <button
              type="submit"
              className="rounded-full bg-brand-700 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              Show
            </button>
          </form>
        </div>
      </div>

      {/* This month at a glance. */}
      <ul aria-label="This month" className="mt-4 flex flex-wrap gap-2">
        {glance
          .filter((item) => item.value > 0 || item.label === 'due')
          .map((item) => (
            <li key={item.label} className={`rounded-full px-3 py-1 text-xs ring-1 ${item.tone}`}>
              <span className="text-sm font-bold tabular-nums">{item.value}</span> {item.label}
            </li>
          ))}
      </ul>

      {/* Month grid (tablet and up). */}
      <div className="mt-4 hidden overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-tile md:block">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">
            {monthTitle.format(monthStart)}, {scope === 'mine' ? 'my work' : 'everyone'}
            {project ? `, ${project.name}` : ''}
          </caption>
          <thead>
            <tr>
              {WEEKDAYS.map((day, index) => (
                <th
                  key={day}
                  scope="col"
                  className={`px-3 py-2.5 text-left text-xs font-semibold tracking-wide uppercase ${index >= 5 ? 'bg-sky-50 text-sky-800' : 'text-zinc-600'}`}
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: days.length / 7 }, (_, week) => (
              <tr key={week}>
                {days.slice(week * 7, week * 7 + 7).map((day, index) => {
                  const key = day.toISOString().slice(0, 10);
                  const inMonth = day.getUTCMonth() === monthStart.getUTCMonth();
                  const isToday = key === todayKey;
                  const weekend = index >= 5;
                  const dayEvents = byDay.get(key) ?? [];
                  const shown = dayEvents.slice(0, CELL_LIMIT);
                  const hidden = dayEvents.slice(CELL_LIMIT);
                  return (
                    <td
                      key={key}
                      aria-current={isToday ? 'date' : undefined}
                      className={`h-32 border border-zinc-100 p-1.5 align-top transition-colors hover:bg-brand-50/30 ${
                        isToday
                          ? 'bg-brand-50/50'
                          : weekend
                            ? inMonth
                              ? 'bg-sky-50/70'
                              : 'bg-sky-50/30'
                            : !inMonth
                              ? 'bg-zinc-50/70'
                              : 'bg-white'
                      }`}
                    >
                      <p className="flex items-center gap-1.5 px-0.5">
                        <span
                          className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums ${
                            isToday
                              ? 'bg-brand-700 text-white shadow-sm'
                              : weekend
                                ? inMonth
                                  ? 'text-sky-800'
                                  : 'text-sky-300'
                                : inMonth
                                  ? 'text-zinc-800'
                                  : 'text-zinc-400'
                          }`}
                        >
                          {day.getUTCDate()}
                        </span>
                        {isToday && <span className="text-[11px] font-semibold text-brand-800">Today</span>}
                        {weekend && inMonth && !isToday && (
                          <span className="text-[11px] font-medium text-sky-700">Weekend</span>
                        )}
                        {dayEvents.length > 0 && !isToday && (
                          <span className="sr-only">{`, ${dayEvents.length} items`}</span>
                        )}
                      </p>
                      <SprintThreads lanes={threadLanes} day={key} />
                      <ul className="mt-1 space-y-1">
                        {shown.map((event) => (
                          <li key={event.id}>{eventLink(event, true)}</li>
                        ))}
                      </ul>
                      {hidden.length > 0 && (
                        <details className="mt-1">
                          <summary className="cursor-pointer rounded-md px-1 text-xs font-semibold text-brand-800 hover:bg-brand-50">
                            {hidden.length} more
                          </summary>
                          <ul className="mt-1 space-y-1">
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
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-700" aria-label="Legend">
        {(
          [
            ['due', 'Ticket due', null],
            ['overdue', 'Overdue', null],
            ['sprint_start', 'Sprint starts', KIND_MARKS.sprint_start],
            ['sprint_end', 'Sprint ends', KIND_MARKS.sprint_end],
            ['release', 'Release', KIND_MARKS.release],
            ['deadline', 'Project deadline', KIND_MARKS.deadline],
            ['leave', 'On leave', KIND_MARKS.leave],
          ] as const
        ).map(([kind, label, mark]) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`inline-flex h-4 w-5 items-center justify-center rounded-[4px] border border-l-[3px] text-[9px] ${
                kind === 'overdue' ? OVERDUE_STYLE : KIND_STYLES[kind]
              }`}
            >
              {mark}
            </span>
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="font-semibold text-amber-700">
            ⚠
          </span>
          Due while the assignee is on leave
        </li>
      </ul>

      {/* Agenda (phones): only days with something on them. */}
      <div className="mt-4 md:hidden">
        {monthEvents.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-6 text-center text-sm text-zinc-700">
            Nothing dated this month.
          </p>
        ) : (
          <ol className="space-y-3">
            {[...new Set(monthEvents.map((event) => event.day))].map((key) => (
              <li key={key} className="rounded-xl border border-zinc-200/80 bg-white p-3 shadow-tile">
                <h3
                  className={`flex items-center gap-2 text-sm font-semibold ${key === todayKey ? 'text-brand-800' : 'text-zinc-900'}`}
                >
                  {agendaDay.format(new Date(`${key}T00:00:00Z`))}
                  {key === todayKey && (
                    <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[11px] text-white">Today</span>
                  )}
                </h3>
                <ul className="mt-2 space-y-1">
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
        <p className="mt-3 hidden rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-3 text-sm text-zinc-700 md:block">
          Nothing dated {scope === 'mine' ? 'for you ' : ''}this month. Give tickets a due date, or set sprint, release
          and project dates, and they appear here.
        </p>
      )}

      <section
        aria-labelledby="leave-heading"
        className="mt-8 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-tile sm:p-6"
      >
        <div className="flex flex-wrap items-start gap-4">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-lg text-green-800 ring-1 ring-green-200"
          >
            {KIND_MARKS.leave}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="leave-heading" className="text-base font-bold text-zinc-900">
              Leave in {monthTitle.format(monthStart)}
            </h2>
            <p className="mt-0.5 text-sm text-zinc-600">
              For planning only; formal leave still goes through HR. Anyone can add leave for anyone. It can be removed
              by the person on leave, whoever added it, or a Manager.
            </p>
          </div>
          <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-900 ring-1 ring-green-200">
            {monthLeaves.length} {monthLeaves.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        <details className="group mt-4 rounded-xl border border-zinc-200 bg-zinc-50/60 open:bg-white">
          <summary className="list-none cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold text-brand-800 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
            <span aria-hidden="true" className="mr-1.5 inline-block transition-transform group-open:rotate-45">
              ＋
            </span>
            Add leave
          </summary>
          <div className="px-4 pb-4">
            <LeaveForm
              people={people.map((person) => ({ id: person.id, name: person.name }))}
              defaultPersonId={user.id}
              action={addLeaveAction}
            />
          </div>
        </details>

        {monthLeaves.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-600">
            No leave {scope === 'mine' || project ? 'for these people ' : ''}this month.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 lg:grid-cols-2">
            {monthLeaves.map((leave) => {
              const single = leave.start.getTime() === leave.end.getTime();
              return (
                <li
                  key={leave.id}
                  id={`leave-${leave.id}`}
                  className="flex scroll-mt-20 flex-wrap items-start gap-3 rounded-xl border border-zinc-200 bg-white p-4 transition target:border-green-300 target:bg-green-50 target:ring-2 target:ring-green-200"
                >
                  <Avatar userId={leave.personId} name={leave.personName} />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold text-zinc-900">
                      <Link href={`/people/${leave.personId}`} className="hover:underline">
                        {leave.personName}
                      </Link>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-900 ring-1 ring-green-200">
                        {single
                          ? formatDueDate(leave.start)
                          : `${formatDueDate(leave.start)} – ${formatDueDate(leave.end)}`}
                      </span>
                      <span className="text-xs text-zinc-700">{describeLeave(leave)}</span>
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">Added by {leave.createdByName}</p>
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

/** Most threads drawn in one day; more sprints than this still show their start and end items. */
const MAX_THREAD_LANES = 3;

/**
 * Puts each sprint on the first lane that is free by its start day, so overlapping sprints sit on separate lines
 * and a sprint keeps the same line on every day it covers.
 */
function laneSprints(spans: SprintSpan[]): SprintSpan[][] {
  const lanes: SprintSpan[][] = [];
  for (const span of spans) {
    const lane = lanes.find((row) => row[row.length - 1]!.end < span.start);
    if (lane) {
      lane.push(span);
    } else if (lanes.length < MAX_THREAD_LANES) {
      lanes.push([span]);
    }
  }
  return lanes;
}

/**
 * The thread that joins a sprint's start to its end: a line through every day it covers, with a dot on the first
 * and last day. Lanes keep their place even on days without a sprint, so lines stay straight across a week.
 */
function SprintThreads({ lanes, day }: { lanes: SprintSpan[][]; day: string }) {
  if (lanes.length === 0) {
    return null;
  }
  return (
    <div className="mt-1 space-y-1" aria-hidden="true">
      {lanes.map((lane, index) => {
        const span = lane.find((item) => item.start <= day && day <= item.end);
        if (!span) {
          return <div key={index} className="h-2" />;
        }
        const first = day === span.start;
        const last = day === span.end;
        const tone = span.done ? 'bg-violet-300' : 'bg-violet-500';
        return (
          <div
            key={index}
            title={`${span.title} · ${span.projectName}`}
            className={`relative flex h-2 items-center ${first ? 'ml-1' : '-ml-[7px]'} ${last ? 'mr-1' : '-mr-[7px]'}`}
          >
            <span className={`h-0.5 w-full ${tone} ${first ? 'rounded-l-full' : ''} ${last ? 'rounded-r-full' : ''}`} />
            {first && <span className={`absolute left-0 h-2 w-2 rounded-full ${tone}`} />}
            {last && <span className={`absolute right-0 h-2 w-2 rounded-full ${tone}`} />}
          </div>
        );
      })}
    </div>
  );
}
