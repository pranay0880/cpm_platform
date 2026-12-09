import { Suspense } from 'react';
import Link from 'next/link';
import { columnHeaderColor } from '@/components/board/column-colors';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { getBoard, parseBoardFilters, UNASSIGNED, type BoardFilters } from '@/lib/services/board';
import { TASK_TYPE_LABELS, TASK_TYPES } from '@/lib/tasks/constants';
import { BoardDndProvider, DraggableCard, DropColumn } from '@/components/board/board-dnd';
import { BoardCardBody, PRIORITY_ACCENT } from '@/components/board/board-card-body';
import { canEditTask } from '@/lib/auth/permissions';
import { SprintSwitcher } from '@/components/board/sprint-switcher';

export async function generateMetadata({ params }: PageProps<'/projects/[code]/board'>): Promise<Metadata> {
  return { title: `${(await params).code} board` };
}

export default function BoardPage({ params, searchParams }: PageProps<'/projects/[code]/board'>) {
  return (
    <main className="w-full flex-1 bg-white px-6 py-5">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading board…</p>}>
        <BoardView code={params.then((value) => value.code)} searchParams={searchParams} />
      </Suspense>
    </main>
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

function QuickFilter({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <li>
      <Link
        href={href}
        className={`rounded px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
          active ? 'bg-brand-700 font-medium text-white' : 'text-brand-800 hover:bg-brand-50'
        }`}
      >
        {children}
        {active && <span className="sr-only"> (active, select to remove)</span>}
      </Link>
    </li>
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
  const board = await getBoard(projectCode, filters, user.id);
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
  const anyFilter = Boolean(filters.assignee || filters.type || filters.mine || filters.recent);

  return (
    <>
      <p className="text-sm text-zinc-700">
        <Link href={`/projects/${projectCode}`} className="text-brand-800 hover:underline">
          {board.project.name}
        </Link>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">
          {board.sprint?.name ?? board.release?.name ?? 'Board: all tasks'}
        </h1>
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
      {board.sprint?.goal && <p className="mt-1 text-sm text-zinc-700">Goal: {board.sprint.goal}</p>}

      <nav aria-label="Quick filters" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600">Quick filters:</span>
        <ul className="flex flex-wrap items-center gap-1">
          {board.assignees.map((person) => (
            <QuickFilter
              key={person.id}
              href={filterHref(projectCode, filters, {
                assignee: filters.assignee === person.id ? null : person.id,
              })}
              active={filters.assignee === person.id}
            >
              {person.name}
            </QuickFilter>
          ))}
          <QuickFilter
            href={filterHref(projectCode, filters, {
              assignee: filters.assignee === UNASSIGNED ? null : UNASSIGNED,
            })}
            active={filters.assignee === UNASSIGNED}
          >
            No assignee
          </QuickFilter>
          {TASK_TYPES.filter((type) => type !== 'epic').map((type) => (
            <QuickFilter
              key={type}
              href={filterHref(projectCode, filters, {
                type: filters.type === type ? null : type,
              })}
              active={filters.type === type}
            >
              {TASK_TYPE_LABELS[type]}
            </QuickFilter>
          ))}
          <QuickFilter
            href={filterHref(projectCode, filters, {
              mine: filters.mine ? null : '1',
            })}
            active={filters.mine}
          >
            Only my tasks
          </QuickFilter>
          <QuickFilter
            href={filterHref(projectCode, filters, {
              recent: filters.recent ? null : '1',
            })}
            active={filters.recent}
          >
            Recently updated
          </QuickFilter>
        </ul>
        {anyFilter && (
          <Link
            href={filterHref(projectCode, filters, {
              assignee: null,
              type: null,
              mine: null,
              recent: null,
            })}
            className="text-sm text-zinc-700 underline"
          >
            Clear filters
          </Link>
        )}
      </nav>

      <BoardDndProvider>
        <div className="mt-2 overflow-x-auto">
          <div className="w-full min-w-fit">
            <div className="grid items-start gap-2 border-b border-zinc-200 pb-2" style={gridStyle}>
              {board.columns.map((column) =>
                collapsed.has(column.id) ? (
                  <Link
                    key={column.id}
                    href={toggleHref(column.id)}
                    scroll={false}
                    title={`Expand ${column.name}`}
                    className={`flex items-center justify-center gap-0.5 rounded border-t-4 ${columnHeaderColor(column.id, column.category)} py-1.5 text-xs font-semibold hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700`}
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
                    className={`flex items-center gap-1 rounded border-t-4 ${columnHeaderColor(column.id, column.category)} px-3 py-1.5 text-xs font-semibold uppercase tracking-wide`}
                  >
                    <span>
                      {column.name} <span className="font-normal">{column.count}</span>
                    </span>
                    <Link
                      href={toggleHref(column.id)}
                      scroll={false}
                      title="Collapse column"
                      aria-label={`Collapse ${column.name} column`}
                      className="ml-auto rounded p-1 text-current hover:bg-black/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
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
              <p className="py-8 text-sm text-zinc-600">
                {anyFilter ? 'No tasks match these filters.' : 'This project has no tasks yet.'}
              </p>
            ) : (
              board.lanes.map((lane) => {
                const laneEditable = canEditTask(user, {
                  assigneeId: lane.key === UNASSIGNED ? null : lane.key,
                });
                return (
                  <details key={lane.key} open className="border-b border-zinc-200">
                    <summary className="cursor-pointer py-2.5 text-sm font-medium text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
                      {lane.name}{' '}
                      <span className="font-normal text-zinc-600">
                        {lane.total} {lane.total === 1 ? 'task' : 'tasks'}
                      </span>
                    </summary>
                    <div className="grid gap-2 pb-3" style={gridStyle}>
                      {board.columns.map((column) => {
                        const cards = lane.cardsByStatus[column.id] ?? [];
                        if (collapsed.has(column.id)) {
                          return (
                            <div
                              key={column.id}
                              aria-hidden="true"
                              className={`flex min-h-16 justify-center rounded py-2 text-xs font-semibold uppercase tracking-wide ${columnHeaderColor(column.id, column.category)}`}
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
                          >
                            {cards.map((card) => (
                              <DraggableCard
                                key={card.taskCode}
                                taskCode={card.taskCode}
                                statusId={column.id}
                                canMove={laneEditable}
                                accentClass={PRIORITY_ACCENT[card.priority]}
                              >
                                <BoardCardBody card={card} />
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
