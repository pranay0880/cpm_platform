'use client';

import { useId, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useBooleanPref } from './sidebar';
import { COLLAPSIBLE_TEXT, RAIL_ROW } from './sidebar-classes';

/**
 * Sidebar accordion section (Sprints, Projects): the heading toggles its list open or closed.
 * Open by default; each section's choice is remembered in localStorage. The heading carries the
 * section's icon; rows have none. In the collapsed desktop rail only the heading icon shows.
 *
 * When the current page belongs to the section (`activePattern`), the heading icon turns brand purple, and wherever
 * its rows can't be seen (the collapsed rail, or the section closed) the heading carries the same left bar and tint
 * as a current link, so you can always tell where you are.
 */
/** The current-link marker from SideLink: a dark bar on the sidebar's left edge and a light tint. */
const MARKER =
  'relative before:absolute before:inset-y-1 before:-left-3 before:w-1 before:rounded-r-full before:bg-brand-800 bg-brand-50';
const MARKER_WHEN_RAIL =
  'relative lg:group-data-[expanded=false]/side:before:absolute lg:group-data-[expanded=false]/side:before:inset-y-1 lg:group-data-[expanded=false]/side:before:-left-3 lg:group-data-[expanded=false]/side:before:w-1 lg:group-data-[expanded=false]/side:before:rounded-r-full lg:group-data-[expanded=false]/side:before:bg-brand-800 lg:group-data-[expanded=false]/side:bg-brand-50';

export function NavSection({
  id,
  title,
  icon,
  activePattern,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  /** Regex for the paths whose pages belong to this section. */
  activePattern?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const holdsCurrent = activePattern ? new RegExp(activePattern).test(pathname) : false;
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
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 ${RAIL_ROW} text-xs font-semibold tracking-[0.1em] text-zinc-500 uppercase hover:bg-zinc-100 hover:text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${holdsCurrent ? (open ? MARKER_WHEN_RAIL : MARKER) : ''}`}
        >
          <span
            aria-hidden="true"
            className={`flex h-4 w-4 shrink-0 items-center justify-center ${holdsCurrent ? 'text-brand-800' : 'text-zinc-500'}`}
          >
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
