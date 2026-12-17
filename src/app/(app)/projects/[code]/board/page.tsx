import { Suspense } from 'react';
import type React from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/people/avatar';
import { columnHeaderColor } from '@/components/board/column-colors';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { getBoard, parseBoardFilters, UNASSIGNED, type BoardFilters } from '@/lib/services/board';
import { TASK_TYPE_LABELS, TASK_TYPES } from '@/lib/tasks/constants';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { BoardDndProvider, DraggableCard, DropColumn } from '@/components/board/board-dnd';
import { BoardCardBody, PRIORITY_ACCENT } from '@/components/board/board-card-body';
import { canEditTask, canMoveToDone, canReopen } from '@/lib/auth/permissions';
import { SprintSwitcher } from '@/components/board/sprint-switcher';
import { DropdownDetails } from '@/components/ui/dropdown-details';
import { TaskSidePanel } from '@/components/board/task-side-panel';
import { TaskDetail } from '@/components/tasks/task-detail';
import { LiveRefresh } from '@/components/projects/live-refresh';
import { getProjectVersion } from '@/lib/services/project-version';
import { io } from 'next/cache';
import { sprintTimeLeft, type SprintTimeLeft } from '@/lib/sprints/time-left';

const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const TIME_LEFT_TONE: Record<SprintTimeLeft['tone'], string> = {
  neutral: 'bg-zinc-100 text-zinc-800',
  soon: 'bg-amber-100 text-amber-900',
  overdue: 'bg-red-100 text-red-800',
  done: 'bg-green-100 text-green-800',
};

export async function generateMetadata({ params }: PageProps<'/projects/[code]/board'>): Promise<Metadata> {
  return { title: `${(await params).code} board` };
}

export default function BoardPage({ params, searchParams }: PageProps<'/projects/[code]/board'>) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-5 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading board…</p>}>
        <BoardView code={params.then((value) => value.code)} searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <BoardTaskPanel searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const TASK_CODE = /^P\d+-\d{4,}$/i;

/** The ticket chosen on the board (?task=P1-0004), in a side panel. Streams separately from the board. */
async function BoardTaskPanel({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const value = (await searchParams).task;
  const taskCode = (Array.isArray(value) ? value[0] : value)?.toUpperCase();
  if (!taskCode || !TASK_CODE.test(taskCode)) {
    return null;
  }
  return (
    <TaskSidePanel taskCode={taskCode}>
      {/* Keyed so switching tickets shows the loading line instead of the previous ticket. */}
      <Suspense key={taskCode} fallback={<p className="text-sm text-zinc-600">Loading {taskCode}…</p>}>
        <TaskDetail code={Promise.resolve(taskCode)} variant="panel" />
      </Suspense>
    </TaskSidePanel>
  );
}

type FilterPatch = Partial<Record<keyof BoardFilters, string | null>>;

/** URL for the board with one quick filter toggled. Assignee and "mine" exclude each other. */
function filterHref(code: string, current: BoardFilters, patch: FilterPatch): string {
  const next: Record<string, string | null> = {
    assignee: current.assignee,
    type: current.type,
    mine: current.mine ? '1' : null,
    recent: current.recent ? '1' : null,
    sprint: current.sprint,
    release: current.release,
    collapsed: current.collapsed.join(',') || null,
    ...patch,
  };
  if (patch.assignee) {
    next.mine = null;
  }
  if (patch.mine) {
    next.assignee = null;
  }
  const query = new URLSearchParams(
    Object.entries(next).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  return `/projects/${code}/board${query ? `?${query}` : ''}`;
}

function QuickFilter({
  href,
  active,
  children,
  icon,
}: {
  href: string;
  active: boolean;
  children: string;
  icon?: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        scroll={false}
        aria-current={active ? 'true' : undefined}
        className={`inline-flex h-8 items-center gap-1.5 rounded-full text-[13px] leading-none font-medium whitespace-nowrap ring-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${icon ? 'px-2.5' : 'px-3'} ${
          active
            ? 'bg-brand-700 text-white shadow-sm ring-brand-700'
            : 'bg-white text-zinc-700 ring-zinc-200 hover:bg-brand-50 hover:text-brand-900 hover:ring-brand-200'
        }`}
      >
        {icon && <span className="flex h-5 shrink-0 items-center [&_svg]:block">{icon}</span>}
        {children}
        {active ? (
          <>
            <span aria-hidden="true" className="-mr-1 text-xs opacity-80">
              ✕
            </span>
            <span className="sr-only"> (active, select to remove)</span>
          </>
        ) : null}
      </Link>
    </li>
  );
}

/** How many people show as avatars before the rest move into the "+N" list. */
const VISIBLE_PEOPLE = 6;

interface PeopleFilterPerson {
  id: string;
  name: string;
  avatar: string | null;
  active: boolean;
  href: string;
}

/**
 * People as a row of overlapping avatars (name on hover), so the bar stays one line however big the team.
 * The first few show; the rest are in a scrollable "+N" list. A selected person is always visible.
 */
function PeopleFilter({ people }: { people: PeopleFilterPerson[] }) {
  const selected = people.find((person) => person.active);
  const ordered = selected ? [selected, ...people.filter((person) => person !== selected)] : people;
  const visible = ordered.slice(0, VISIBLE_PEOPLE);
  const more = ordered.slice(VISIBLE_PEOPLE);
  return (
    <li className="flex items-center">
      <ul className="flex items-center -space-x-1.5">
        {visible.map((person) => (
          <li key={person.id} className="relative hover:z-10 focus-within:z-10">
            <Link
              href={person.href}
              scroll={false}
              aria-current={person.active ? 'true' : undefined}
              title={person.active ? `${person.name} (select to remove)` : person.name}
              className={`peer block rounded-full transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                person.active ? 'z-10 ring-2 ring-brand-700 ring-offset-2' : 'ring-2 ring-white'
              }`}
            >
              <Avatar userId={person.id} name={person.name} avatar={person.avatar} size="md" />
              <span className="sr-only">
                {person.name}
                {person.active ? ' (active, select to remove)' : ''}
              </span>
            </Link>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-full left-1/2 z-20 mt-1.5 -translate-x-1/2 rounded-md bg-zinc-900 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 shadow-pop transition peer-hover:opacity-100 peer-focus-visible:opacity-100"
            >
              {person.name}
            </span>
          </li>
        ))}
      </ul>
      {more.length > 0 && (
        <DropdownDetails className="relative ml-1">
          <summary
            aria-label={`${more.length} more people`}
            className="flex h-9 min-w-9 cursor-pointer list-none items-center justify-center rounded-full bg-white px-2 text-xs font-semibold text-zinc-700 ring-1 ring-zinc-200 hover:bg-brand-50 hover:text-brand-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 [&::-webkit-details-marker]:hidden"
          >
            +{more.length}
          </summary>
          <ul className="absolute left-0 z-30 mt-1.5 max-h-72 w-64 overflow-y-auto rounded-xl border border-zinc-200/80 bg-white p-1 shadow-pop">
            {more.map((person) => (
              <li key={person.id}>
                <Link
                  href={person.href}
                  scroll={false}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-zinc-900 hover:bg-brand-50 focus:bg-brand-50 focus:outline-none"
                >
                  <Avatar userId={person.id} name={person.name} avatar={person.avatar} />
                  <span className="truncate">{person.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </DropdownDetails>
      )}
    </li>
  );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 lg:border-l lg:border-zinc-200 lg:pl-5 lg:first:border-l-0 lg:first:pl-0">
      <span className="flex h-8 items-center text-[11px] leading-none font-semibold tracking-wider text-zinc-500 uppercase">
        {label}
      </span>
      <ul className="flex flex-wrap items-center gap-1.5">{children}</ul>
    </div>
  );
}

async function BoardView({
  code,
  searchParams,
}: {
  code: Promise<string>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const filters = parseBoardFilters(await searchParams);
  const [board, version] = await Promise.all([getBoard(projectCode, filters, user.id), getProjectVersion(projectCode)]);
  // Days left is measured from now, so it is worked out per request.
  await io();
  const timeLeft = board?.sprint ? sprintTimeLeft(board.sprint, new Date(), APP_TIME_ZONE) : null;
  if (!board) {
    notFound();
  }

  const collapsed = new Set(filters.collapsed.filter((id) => board.columns.some((column) => column.id === id)));
  const gridStyle = {
    gridTemplateColumns: board.columns
      .map((column) => (collapsed.has(column.id) ? '2.75rem' : 'minmax(10rem, 1fr)'))
      .join(' '),
  };
  const toggleHref = (columnId: string) => {
    const next = collapsed.has(columnId) ? [...collapsed].filter((id) => id !== columnId) : [...collapsed, columnId];
    return filterHref(projectCode, filters, {
      collapsed: next.join(',') || null,
    });
  };
  // Cards open in the side panel: same board URL plus ?task=.
  const params = await searchParams;
  const openTask = typeof params.task === 'string' ? params.task.toUpperCase() : null;
  const taskHref = (taskCode: string) => {
    const base = filterHref(projectCode, filters, {});
    return `${base}${base.includes('?') ? '&' : '?'}task=${taskCode}`;
  };
  const anyFilter = Boolean(filters.assignee || filters.type || filters.mine || filters.recent);

  return (
    <>
      <LiveRefresh projectCode={projectCode} version={version} />
      <p className="text-sm text-zinc-600">
        <Link href={`/projects/${projectCode}`} className="hover:text-brand-800 hover:underline">
          {board.project.name}
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-zinc-900">
          {board.sprint?.name ?? board.release?.name ?? 'Board: all tasks'}
        </h1>
        {timeLeft && (
          <span
            title={timeLeft.title}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TIME_LEFT_TONE[timeLeft.tone]}`}
          >
            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M8 4.8V8l2.2 1.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            {timeLeft.label}
            <span className="sr-only">, {timeLeft.title}</span>
          </span>
        )}
        {board.sprints.length > 0 && (
          <SprintSwitcher
            currentId={board.sprint?.id ?? null}
            options={board.sprints.map((item) => ({
              id: item.id,
              name: item.name,
              state: item.state,
              href: filterHref(projectCode, filters, { sprint: item.id, release: null }),
            }))}
          />
        )}
      </div>
      {board.sprint?.goal && (
        <p className="mt-2 inline-flex max-w-full items-center gap-2 rounded-full bg-brand-50/70 px-3 py-1 text-xs text-brand-900 ring-1 ring-brand-100">
          <span aria-hidden="true">🎯</span>
          <span className="truncate">
            <span className="font-semibold">Goal:</span> {board.sprint.goal}
          </span>
        </p>
      )}

      <nav
        aria-label="Quick filters"
        className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2.5 rounded-2xl border border-zinc-200/80 bg-zinc-50/60 px-4 py-2.5"
      >
        <FilterGroup label="People">
          <PeopleFilter
            people={board.assignees.map((person) => ({
              ...person,
              active: filters.assignee === person.id,
              href: filterHref(projectCode, filters, {
                assignee: filters.assignee === person.id ? null : person.id,
              }),
            }))}
          />
          <QuickFilter
            href={filterHref(projectCode, filters, {
              assignee: filters.assignee === UNASSIGNED ? null : UNASSIGNED,
            })}
            active={filters.assignee === UNASSIGNED}
            icon={
              <span
                aria-hidden="true"
                className="flex h-5 w-5 items-center justify-center rounded-full border border-dashed border-current text-[10px] opacity-60"
              >
                ?
              </span>
            }
          >
            No assignee
          </QuickFilter>
        </FilterGroup>
        <FilterGroup label="Type">
          {TASK_TYPES.filter((type) => type !== 'epic').map((type) => (
            <QuickFilter
              key={type}
              href={filterHref(projectCode, filters, {
                type: filters.type === type ? null : type,
              })}
              active={filters.type === type}
              icon={<TaskTypeIcon type={type} decorative />}
            >
              {TASK_TYPE_LABELS[type]}
            </QuickFilter>
          ))}
        </FilterGroup>
        <FilterGroup label="Show">
          <QuickFilter
            href={filterHref(projectCode, filters, {
              mine: filters.mine ? null : '1',
            })}
            active={filters.mine}
            icon={<span aria-hidden="true">👤</span>}
          >
            Only my tasks
          </QuickFilter>
          <QuickFilter
            href={filterHref(projectCode, filters, {
              recent: filters.recent ? null : '1',
            })}
            active={filters.recent}
            icon={<span aria-hidden="true">🕒</span>}
          >
            Recently updated
          </QuickFilter>
        </FilterGroup>
        {anyFilter && (
          <Link
            href={filterHref(projectCode, filters, {
              assignee: null,
              type: null,
              mine: null,
              recent: null,
            })}
            className="ml-auto inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold text-red-700 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <span aria-hidden="true">✕ </span>Clear filters
          </Link>
        )}
      </nav>

      <BoardDndProvider>
        <div className="mt-2 overflow-x-auto">
          <div className="w-full min-w-fit">
            <div className="grid items-start gap-2 pt-1 pb-3" style={gridStyle}>
              {board.columns.map((column) =>
                collapsed.has(column.id) ? (
                  <Link
                    key={column.id}
                    href={toggleHref(column.id)}
                    scroll={false}
                    title={`Expand ${column.name}`}
                    className={`flex items-center justify-center gap-0.5 rounded-md border-t-[3px] ${columnHeaderColor(column.id, column.category)} py-2 text-xs font-semibold hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700`}
                  >
                    <span className="sr-only">Expand column {column.name}, </span>
                    <span>{column.count}</span>
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                      <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </Link>
                ) : (
                  <div
                    key={column.id}
                    className={`flex items-center gap-2 rounded-md border-t-[3px] ${columnHeaderColor(column.id, column.category)} px-3 py-2 text-xs font-bold tracking-wide uppercase shadow-[0_1px_2px_rgb(0_0_0/0.04)]`}
                  >
                    <span className="truncate">{column.name}</span>
                    <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums ring-1 ring-black/5">
                      {column.count}
                    </span>
                    <Link
                      href={toggleHref(column.id)}
                      scroll={false}
                      title="Collapse column"
                      aria-label={`Collapse ${column.name} column`}
                      className="ml-auto rounded-lg p-1 text-current opacity-60 hover:bg-black/10 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                    >
                      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                        <path
                          d="M10 3L5 8l5 5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </Link>
                  </div>
                ),
              )}
            </div>

            {board.lanes.length === 0 ? (
              <p className="mt-2 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/60 py-10 text-center text-sm text-zinc-600">
                {anyFilter ? 'No tasks match these filters.' : 'This project has no tasks yet.'}
              </p>
            ) : (
              board.lanes.map((lane) => {
                const laneEditable = canEditTask(user, {
                  assigneeId: lane.key === UNASSIGNED ? null : lane.key,
                });
                return (
                  <details key={lane.key} open className="mt-1 border-t border-zinc-100 first:border-t-0">
                    <summary className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
                      {lane.key === UNASSIGNED ? (
                        <span
                          aria-hidden="true"
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-zinc-300 text-xs text-zinc-500"
                        >
                          ?
                        </span>
                      ) : (
                        <Avatar userId={lane.key} name={lane.name} avatar={lane.avatar} />
                      )}
                      {lane.name}
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                        {lane.total} {lane.total === 1 ? 'task' : 'tasks'}
                      </span>
                    </summary>
                    <div className="grid gap-2 pb-4" style={gridStyle}>
                      {board.columns.map((column) => {
                        const cards = lane.cardsByStatus[column.id] ?? [];
                        if (collapsed.has(column.id)) {
                          return (
                            <div
                              key={column.id}
                              aria-hidden="true"
                              className={`flex min-h-20 justify-center rounded-md py-2 text-xs font-semibold uppercase tracking-wide ${columnHeaderColor(column.id, column.category)}`}
                            >
                              <span className="[writing-mode:vertical-rl]">{column.name}</span>
                            </div>
                          );
                        }
                        return (
                          <DropColumn
                            key={column.id}
                            statusId={column.id}
                            statusName={column.name}
                            label={`${column.name}, ${lane.name}`}
                            isDone={column.category === 'done'}
                          >
                            {cards.map((card) => (
                              <DraggableCard
                                key={card.taskCode}
                                taskCode={card.taskCode}
                                statusId={column.id}
                                canMove={
                                  laneEditable &&
                                  !card.awaitingApproval &&
                                  (!card.done || canReopen(user, card, board.project))
                                }
                                canDone={canMoveToDone(user, card, board.project)}
                                accentClass={PRIORITY_ACCENT[card.priority]}
                              >
                                <BoardCardBody
                                  card={card}
                                  href={taskHref(card.taskCode)}
                                  selected={card.taskCode === openTask}
                                />
                              </DraggableCard>
                            ))}
                          </DropColumn>
                        );
                      })}
                    </div>
                  </details>
                );
              })
            )}
          </div>
        </div>
      </BoardDndProvider>
    </>
  );
}
