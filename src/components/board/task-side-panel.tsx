'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** The board URL without the open ticket: closing keeps the board's filters and sprint. */
function useCloseHref(): string {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  params.delete('task');
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * A ticket opened from the board, in a panel on the right. The board stays usable beside it:
 * another card opens in the same panel. Escape or × closes it; "Open full view" opens the
 * ticket page in a new tab.
 */
export function TaskSidePanel({ taskCode, children }: { taskCode: string; children: ReactNode }) {
  const router = useRouter();
  const closeHref = useCloseHref();
  const panel = useRef<HTMLElement>(null);
  const close = () => router.push(closeHref, { scroll: false });

  // Move focus into the panel when it opens or shows another ticket, so keyboard and screen
  // reader users land on it.
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, [taskCode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = target?.closest('input, textarea, select, [contenteditable="true"], dialog[open]');
      if (event.key === 'Escape' && !event.defaultPrevented && !editing) {
        router.push(closeHref, { scroll: false });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [router, closeHref]);

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-labelledby="task-panel-title"
      className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-zinc-200 bg-white shadow-pop focus:outline-none sm:w-[40rem] sm:max-w-[calc(100vw-5rem)] motion-safe:animate-[panel-in_200ms_ease-out]"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200 px-5">
        <span className="text-sm font-medium text-zinc-600">{taskCode}</span>
        <a
          href={`/tasks/${taskCode}`}
          target="_blank"
          rel="noopener"
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-brand-800 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 10v3.5H2.5V4H6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Open full view
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button
          type="button"
          onClick={close}
          aria-label="Close ticket panel"
          title="Close (Esc)"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
    </aside>
  );
}
