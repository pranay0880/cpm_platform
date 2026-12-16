'use client';

import { useId, type ReactNode } from 'react';
import { useBooleanPref } from './sidebar';
import { COLLAPSIBLE_TEXT, RAIL_ROW } from './sidebar-classes';

/**
 * Sidebar accordion section (Sprints, Projects): the heading toggles its list open or closed.
 * Open by default; each section's choice is remembered in localStorage. The heading carries the
 * section's icon; rows have none. In the collapsed desktop rail only the heading icon shows.
 */
export function NavSection({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useBooleanPref(`pmp.sidebar.section.${id}`, true);
  const contentId = useId();
  return (
    <section className="mt-4">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen(!open)}
          title={title}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 ${RAIL_ROW} text-xs font-semibold tracking-[0.1em] text-zinc-500 uppercase hover:bg-zinc-100 hover:text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600`}
        >
          <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center text-zinc-500">
            {icon}
          </span>
          <span className={`flex-1 truncate text-left ${COLLAPSIBLE_TEXT}`}>{title}</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            aria-hidden="true"
            className={`transition-transform duration-200 ${open ? '' : '-rotate-90'} ${COLLAPSIBLE_TEXT}`}
          >
            <path
              d="M3.5 5.25 7 8.75l3.5-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </h2>
      {/* Grid-rows animates the height; `inert` keeps a closed list out of tab order and screen readers. */}
      <div
        id={contentId}
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out lg:group-data-[expanded=false]/side:hidden ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden pl-7">{children}</div>
      </div>
    </section>
  );
}
