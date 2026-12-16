'use client';

import { RAIL_ROW } from './sidebar-classes';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

/*
 * Collapsible sidebar.
 * Desktop (lg+): icon-only rail by default. It expands to show labels when the pointer rests on it
 * (if "Expand on hover" is on) or when keyboard focus enters it, floating over the page so nothing
 * shifts. The pin button keeps it open; then it takes real space and the page moves over.
 * Smaller screens: hidden off-canvas, opened from the menu button in the top bar.
 * Pinned and hover choices are remembered in localStorage.
 */

const PINNED_KEY = 'pmp.sidebar.pinned';
const HOVER_KEY = 'pmp.sidebar.hoverExpand';
const PREF_EVENT = 'pmp-sidebar-pref';
const HOVER_OPEN_DELAY_MS = 120;
const HOVER_CLOSE_DELAY_MS = 200;

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(PREF_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(PREF_EVENT, onChange);
  };
}

/** A boolean preference in localStorage; the server render uses the default. */
export function useBooleanPref(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const stored = window.localStorage.getItem(key);
      return stored === null ? fallback : stored === 'true';
    },
    () => fallback,
  );
  const set = useCallback(
    (next: boolean) => {
      window.localStorage.setItem(key, String(next));
      window.dispatchEvent(new Event(PREF_EVENT));
    },
    [key],
  );
  return [value, set];
}

const MobileNavContext = createContext<{ open: boolean; setOpen: (open: boolean) => void } | null>(null);

/** Shares the mobile drawer's open state between the top-bar button and the sidebar. */
export function SidebarProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <MobileNavContext value={{ open, setOpen }}>{children}</MobileNavContext>;
}

function useMobileNav() {
  const context = useContext(MobileNavContext);
  if (!context) {
    throw new Error('Sidebar parts must be inside <SidebarProvider>.');
  }
  return context;
}

const SIDEBAR_ID = 'app-sidebar';

/** Menu button for screens below lg, where the sidebar is a drawer. */
export function MobileMenuButton() {
  const { open, setOpen } = useMobileNav();
  return (
    <button
      type="button"
      aria-controls={SIDEBAR_ID}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="mr-auto flex h-9 w-9 items-center justify-center rounded-xl text-zinc-700 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 lg:hidden"
    >
      <span className="sr-only">{open ? 'Close navigation' : 'Open navigation'}</span>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  );
}

const chevron = (direction: 'left' | 'right') => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path
      d={direction === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export function Sidebar({ brand, children }: { brand: ReactNode; children: ReactNode }) {
  const { open: mobileOpen, setOpen: setMobileOpen } = useMobileNav();
  const [pinned, setPinned] = useBooleanPref(PINNED_KEY, false);
  const [hoverExpand, setHoverExpand] = useBooleanPref(HOVER_KEY, true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const asideRef = useRef<HTMLElement>(null);

  const expanded = pinned || hovered || focused;
  const floating = expanded && !pinned;

  const schedule = (next: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHovered(next), next ? HOVER_OPEN_DELAY_MS : HOVER_CLOSE_DELAY_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, setMobileOpen]);

  return (
    <>
      {/* Desktop spacer: reserves the rail (or the pinned width) so the page never sits under the sidebar. */}
      <div
        aria-hidden="true"
        className={`hidden shrink-0 transition-[width] duration-200 ease-out lg:block ${pinned ? 'w-64' : 'w-[4.5rem]'}`}
      />

      {mobileOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-zinc-900/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        id={SIDEBAR_ID}
        ref={asideRef}
        data-expanded={expanded}
        onMouseEnter={() => hoverExpand && !pinned && schedule(true)}
        onMouseLeave={() => schedule(false)}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!asideRef.current?.contains(event.relatedTarget as Node | null)) setFocused(false);
        }}
        onClick={(event) => {
          // Following a link closes the mobile drawer.
          if ((event.target as HTMLElement).closest('a')) setMobileOpen(false);
        }}
        className={`group/side fixed inset-y-0 left-0 z-50 flex w-64 flex-col overflow-x-hidden border-r border-zinc-200/70 bg-white transition-[width,transform,box-shadow] duration-200 ease-out ${
          mobileOpen ? 'translate-x-0 shadow-pop' : 'max-lg:-translate-x-full'
        } lg:translate-x-0 ${expanded ? 'lg:w-64' : 'lg:w-[4.5rem]'} ${floating ? 'lg:shadow-pop' : ''}`}
      >
        <div className="flex h-16 shrink-0 items-center px-4">{brand}</div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">{children}</div>

        {/* Desktop controls: pin open / collapse, and whether hovering expands. */}
        <div className="hidden shrink-0 border-t border-zinc-100 p-3 lg:block">
          <button
            type="button"
            aria-pressed={pinned}
            onClick={() => {
              setPinned(!pinned);
              setHovered(false);
            }}
            title={pinned ? 'Collapse sidebar' : 'Keep sidebar open'}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 ${RAIL_ROW} text-sm font-medium text-zinc-700 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center text-zinc-500">
              {chevron(pinned ? 'left' : 'right')}
            </span>
            <span className="truncate transition-opacity duration-150 group-data-[expanded=false]/side:opacity-0">
              {pinned ? 'Collapse sidebar' : 'Keep sidebar open'}
            </span>
          </button>
          <div className="mt-1 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-zinc-700 transition-opacity duration-150 hover:bg-zinc-100 group-data-[expanded=false]/side:pointer-events-none group-data-[expanded=false]/side:opacity-0">
            <span aria-hidden="true" className="truncate">
              Expand on hover
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={hoverExpand}
              tabIndex={expanded ? 0 : -1}
              onClick={() => setHoverExpand(!hoverExpand)}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                hoverExpand ? 'bg-brand-700' : 'bg-zinc-300'
              }`}
            >
              <span className="sr-only">Expand on hover</span>
              <span
                className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  hoverExpand ? 'translate-x-4' : ''
                }`}
              />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
