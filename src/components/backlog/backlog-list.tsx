'use client';

import { DropdownDetails } from '@/components/ui/dropdown-details';
import { useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { moveTaskToSprint } from '@/app/(app)/projects/[code]/backlog/actions';
import type { StatusCategory, TaskPriority, TaskType } from '@/lib/tasks/constants';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';
import { StatusLozenge } from '@/components/tasks/status-lozenge';

const DRAG_TYPE = 'application/x-pmp-backlog';
const BACKLOG = 'backlog';

export interface BacklogListRow {
  taskCode: string;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  status: { name: string; category: StatusCategory } | null;
  assigneeName: string | null;
  storyPoints: number | null;
  epicTitle: string | null;
}

export interface BacklogListSection {
  /** Sprint id, or 'backlog'. */
  id: string;
  name: string;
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
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-zinc-700">
        {message}
      </p>
      <div className="space-y-4">
        {sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`${idPrefix}-section-${section.id}`}
            className="rounded-md border border-zinc-200 bg-zinc-50"
          >
            <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
              <Heading id={`${idPrefix}-section-${section.id}`} className="text-sm font-semibold text-zinc-900">
                {section.name}
              </Heading>
              {section.meta && <span className="text-xs text-zinc-700">{section.meta}</span>}
              <span className="text-xs text-zinc-700">
                ({section.rows.length} {section.rows.length === 1 ? 'item' : 'items'})
              </span>
              <span className="ml-auto text-xs text-zinc-700">
                <span className="font-semibold">{section.points}</span> story points
              </span>
              {section.actions}
              {section.goal && <p className="w-full text-xs text-zinc-700">Goal: {section.goal}</p>}
            </header>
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
              className={`min-h-12 space-y-px px-2 pb-2 transition-colors ${
                over === section.id ? 'rounded bg-brand-100 ring-2 ring-brand-600' : ''
              }`}
            >
              {section.rows.length === 0 && (
                <li className="rounded border border-dashed border-zinc-300 px-3 py-3 text-center text-xs text-zinc-600">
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
                  className={`flex cursor-grab items-center gap-2 rounded border border-zinc-200 bg-white px-2 py-1.5 text-sm active:cursor-grabbing ${
                    dragging?.taskCode === row.taskCode ? 'opacity-50' : ''
                  }`}
                >
                  <TaskTypeIcon type={row.type} />
                  <Link href={`/tasks/${row.taskCode}`} className="shrink-0 text-brand-800 hover:underline">
                    {row.taskCode}
                  </Link>
                  <span className="min-w-0 flex-1 truncate text-zinc-900" title={row.title}>
                    {row.title}
                  </span>
                  {row.epicTitle && (
                    <span className="hidden max-w-48 truncate rounded bg-violet-100 px-1.5 text-xs text-violet-900 md:inline">
                      {row.epicTitle}
                    </span>
                  )}
                  {row.status && <StatusLozenge name={row.status.name} category={row.status.category} />}
                  <PriorityIcon priority={row.priority} />
                  <span
                    title={row.storyPoints === null ? 'Not estimated' : `${row.storyPoints} story points`}
                    className="inline-block h-4 min-w-6 rounded-full bg-zinc-200 px-2 text-center text-xs leading-4 font-medium text-zinc-800"
                  >
                    <span aria-hidden="true">{row.storyPoints ?? ''}</span>
                    <span className="sr-only">
                      {row.storyPoints === null ? 'Not estimated' : `${row.storyPoints} story points`}
                    </span>
                  </span>
                  <span
                    title={row.assigneeName ?? 'Unassigned'}
                    className="hidden w-28 truncate text-xs text-zinc-700 sm:inline"
                  >
                    {row.assigneeName ?? 'Unassigned'}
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
                            className="block w-full px-3 py-1.5 text-left text-sm text-zinc-900 hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none disabled:opacity-50"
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
        className="cursor-pointer list-none rounded px-1.5 py-0.5 text-zinc-700 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="absolute right-0 z-10 mt-1 w-52 rounded-2xl border border-zinc-200/80 bg-white py-1 shadow-pop">
        <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-zinc-600">Move to</p>
        <ul>{children}</ul>
      </div>
    </DropdownDetails>
  );
}
