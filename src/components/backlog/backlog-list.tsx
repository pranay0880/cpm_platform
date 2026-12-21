'use client';

import { DropdownDetails } from '@/components/ui/dropdown-details';
import { useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { moveTaskToSprint } from '@/app/(app)/projects/[code]/backlog/actions';
import type { StatusCategory, TaskPriority, TaskType } from '@/lib/tasks/constants';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';
import { StatusLozenge } from '@/components/tasks/status-lozenge';
import { Avatar } from '@/components/people/avatar';

const DRAG_TYPE = 'application/x-pmp-backlog';
const BACKLOG = 'backlog';

export interface BacklogListRow {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  status: { name: string; category: StatusCategory } | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeAvatar: string | null;
  storyPoints: number | null;
  epicTitle: string | null;
}

export interface BacklogListSection {
  /** Sprint id, or 'backlog'. */
  id: string;
  name: string;
  state: 'active' | 'planned' | 'closed' | 'backlog';
  /** "08 Dec 2026 – 22 Dec 2026", or '' */
  dates: string;
  /** e.g. "Active · 08 Dec 2026 – 22 Dec 2026" */
  meta: string;
  goal: string;
  points: number;
  /** Sprint buttons (Start / Complete), rendered on the server. */
  actions?: ReactNode;
  rows: BacklogListRow[];
}

/** Sprints and backlog; rows move between them by drag-and-drop or the Move menu. */
export function BacklogList({
  idPrefix,
  sections,
  headingLevel = 2,
}: {
  /** Keeps element ids unique when several projects share a page. */
  idPrefix: string;
  sections: BacklogListSection[];
  /** 3 when the list sits under a project heading. */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const [message, setMessage] = useState('');
  const [dragging, setDragging] = useState<{ taskCode: string; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const move = (taskCode: string, from: string, to: string) => {
    if (from === to) {
      return;
    }
    const target = sections.find((section) => section.id === to);
    setMessage(`Moving ${taskCode}…`);
    startTransition(async () => {
      const result = await moveTaskToSprint(taskCode, to === BACKLOG ? BACKLOG : to);
      setMessage(result.error ? `${taskCode}: ${result.error}` : `${taskCode} moved to ${target?.name ?? to}.`);
    });
  };

  return (
    <div aria-busy={pending}>
      <p role="status" aria-live="polite" className="min-h-5 text-sm font-medium text-brand-800">
        {message}
      </p>
      <div className="space-y-4">
        {sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`${idPrefix}-section-${section.id}`}
            className={`rounded-2xl border bg-white shadow-tile ${
              section.state === 'active' ? 'border-brand-200' : 'border-zinc-200/80'
            }`}
          >
            <SectionHeader section={section} Heading={Heading} id={`${idPrefix}-section-${section.id}`} />
            <ul
              aria-label={`${section.name} items`}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes(DRAG_TYPE)) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setOver(section.id);
                }
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(event) => {
                event.preventDefault();
                setOver(null);
                const [taskCode, from] = event.dataTransfer.getData(DRAG_TYPE).split('|');
                setDragging(null);
                if (taskCode && from) {
                  move(taskCode, from, section.id);
                }
              }}
              className={`min-h-14 space-y-1.5 rounded-b-2xl p-3 transition-colors ${
                over === section.id ? 'bg-brand-50 ring-2 ring-brand-600 ring-inset' : ''
              }`}
            >
              {section.rows.length === 0 && (
                <li className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-3 py-5 text-center text-sm text-zinc-600">
                  {section.id === BACKLOG ? 'Your backlog is empty.' : 'Drag items here to plan them into this sprint.'}
                </li>
              )}
              {section.rows.map((row) => (
                <li
                  key={row.taskCode}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(DRAG_TYPE, `${row.taskCode}|${section.id}`);
                    event.dataTransfer.effectAllowed = 'move';
                    setDragging({ taskCode: row.taskCode, from: section.id });
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={`group relative flex cursor-grab items-center has-[details[open]]:z-20 gap-2.5 rounded-xl border border-zinc-200/80 bg-white px-2.5 py-2 text-sm transition hover:border-brand-200 hover:shadow-tile active:cursor-grabbing ${
                    dragging?.taskCode === row.taskCode ? 'opacity-40 ring-2 ring-brand-600' : ''
                  } ${row.status?.category === 'done' ? 'bg-zinc-50/70' : ''}`}
                >
                  <span aria-hidden="true" className="-ml-1 text-zinc-300 group-hover:text-zinc-400">
                    ⋮⋮
                  </span>
                  <TaskTypeIcon type={row.type} />
                  <Link
                    href={`/tasks/${row.taskCode}`}
                    className="shrink-0 font-semibold text-brand-800 tabular-nums hover:underline"
                  >
                    {row.taskCode}
                  </Link>
                  <span
                    className={`min-w-0 flex-1 truncate ${row.status?.category === 'done' ? 'text-zinc-500 line-through' : 'text-zinc-900'}`}
                    title={row.title}
                  >
                    {row.title}
                  </span>
                  {row.epicTitle && (
                    <span className="hidden max-w-48 truncate rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-800 ring-1 ring-violet-200 md:inline">
                      {row.epicTitle}
                    </span>
                  )}
                  {row.status && <StatusLozenge name={row.status.name} category={row.status.category} />}
                  <PriorityIcon priority={row.priority} />
                  <span
                    title={row.storyPoints === null ? 'Not estimated' : `${row.storyPoints} story points`}
                    className={`inline-flex h-6 min-w-7 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums ${
                      row.storyPoints === null
                        ? 'border border-dashed border-zinc-300 text-zinc-400'
                        : 'bg-zinc-100 text-zinc-800'
                    }`}
                  >
                    <span aria-hidden="true">{row.storyPoints ?? '–'}</span>
                    <span className="sr-only">
                      {row.storyPoints === null ? 'Not estimated' : `${row.storyPoints} story points`}
                    </span>
                  </span>
                  <span title={row.assigneeName ?? 'Unassigned'} className="shrink-0">
                    {row.assigneeId ? (
                      <Avatar
                        userId={row.assigneeId}
                        name={row.assigneeName ?? 'Former user'}
                        avatar={row.assigneeAvatar}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-zinc-300 text-[11px] text-zinc-400"
                      >
                        ?
                      </span>
                    )}
                    <span className="sr-only">{row.assigneeName ?? 'Unassigned'}</span>
                  </span>
                  <MoveMenu label={`Move ${row.taskCode}`}>
                    {sections
                      .filter((target) => target.id !== section.id)
                      .map((target) => (
                        <li key={target.id}>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={(event) => {
                              (event.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute(
                                'open',
                              );
                              move(row.taskCode, section.id, target.id);
                            }}
                            className="block w-full rounded-lg px-3 py-1.5 text-left text-sm text-zinc-900 hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none disabled:opacity-50"
                          >
                            {target.name}
                          </button>
                        </li>
                      ))}
                  </MoveMenu>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Keyboard/pointer alternative to dragging (WCAG 2.5.7). */
function MoveMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownDetails className="relative">
      <summary
        aria-label={label}
        title="Move to…"
        className="cursor-pointer list-none rounded-lg px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-52 rounded-2xl border border-zinc-200/80 bg-white py-1 shadow-pop">
        <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-zinc-600">Move to</p>
        <ul>{children}</ul>
      </div>
    </DropdownDetails>
  );
}

const STATE_CHIPS: Record<BacklogListSection['state'], { label: string; className: string } | null> = {
  active: { label: 'Active', className: 'bg-green-50 text-green-800 ring-green-200' },
  planned: { label: 'Planned', className: 'bg-brand-50 text-brand-800 ring-brand-200' },
  closed: { label: 'Closed', className: 'bg-zinc-100 text-zinc-700 ring-zinc-200' },
  backlog: null,
};

/** Name, state chip, dates, goal, done progress and the sprint's buttons. */
function SectionHeader({ section, Heading, id }: { section: BacklogListSection; Heading: 'h2' | 'h3'; id: string }) {
  const chip = STATE_CHIPS[section.state];
  const done = section.rows.filter((row) => row.status?.category === 'done').length;
  const progress = section.rows.filter((row) => row.status?.category === 'in_progress').length;
  const total = section.rows.length;
  const isBacklog = section.state === 'backlog';
  return (
    <header
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-t-2xl border-b px-4 py-3 ${
        section.state === 'active'
          ? 'border-brand-100 bg-gradient-to-r from-brand-50 to-white'
          : 'border-zinc-100 bg-zinc-50/60'
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm ring-1 ${
          isBacklog
            ? 'bg-white text-zinc-500 ring-zinc-200'
            : section.state === 'active'
              ? 'bg-brand-700 text-white ring-brand-700'
              : 'bg-white text-brand-700 ring-brand-200'
        }`}
      >
        {isBacklog ? '☰' : '▶'}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Heading id={id} className="text-sm font-bold text-zinc-900">
            {section.name}
          </Heading>
          {chip && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${chip.className}`}>
              {chip.label}
            </span>
          )}
          {section.dates && <span className="text-xs text-zinc-600">{section.dates}</span>}
        </div>
        {section.goal && (
          <p className="mt-0.5 truncate text-xs text-zinc-600" title={section.goal}>
            <span className="font-semibold text-zinc-700">Goal:</span> {section.goal}
          </p>
        )}
      </div>
      <dl className="flex items-center gap-2 text-xs">
        <div className="rounded-full bg-white px-2.5 py-1 text-zinc-700 ring-1 ring-zinc-200">
          <dt className="inline">Items </dt>
          <dd className="inline font-bold text-zinc-900 tabular-nums">{total}</dd>
        </div>
        <div className="rounded-full bg-white px-2.5 py-1 text-zinc-700 ring-1 ring-zinc-200">
          <dt className="inline">Points </dt>
          <dd className="inline font-bold text-zinc-900 tabular-nums">{section.points}</dd>
        </div>
      </dl>
      {!isBacklog && total > 0 && (
        <div
          className="flex w-36 items-center gap-2"
          title={`${done} done, ${progress} in progress, ${total - done - progress} to do`}
        >
          <span aria-hidden="true" className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200">
            <span className="bg-brand-600" style={{ width: `${(done / total) * 100}%` }} />
            <span className="bg-teal-500" style={{ width: `${(progress / total) * 100}%` }} />
          </span>
          <span className="text-xs font-semibold text-zinc-700 tabular-nums">
            {Math.round((done / total) * 100)}%<span className="sr-only"> done</span>
          </span>
        </div>
      )}
      {section.actions}
    </header>
  );
}
