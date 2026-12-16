'use client';

import { useActionState, useEffect, useId, useRef, useState } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

interface StatusOption {
  id: string;
  name: string;
  /** Shown but not selectable, e.g. Done for people who may not close this ticket. */
  locked?: boolean;
}

interface StatusMenuProps {
  currentStatus: StatusOption;
  statuses: StatusOption[];
  action: (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;
  /** Why locked statuses can't be chosen (tooltip and screen-reader text). */
  lockedReason?: string;
}

/**
 * Button showing the current status; opens a list of the other statuses as submit buttons.
 * Nothing changes until the user picks one (no change-on-select).
 */
export function StatusMenu({ currentStatus, statuses, action, lockedReason }: StatusMenuProps) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: MouseEvent | KeyboardEvent) => {
      const outside = event instanceof MouseEvent && !wrapperRef.current?.contains(event.target as Node);
      const escape = event instanceof KeyboardEvent && event.key === 'Escape';
      if (outside || escape) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={pending}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
      >
        <span className="sr-only">Status: </span>
        {pending ? 'Saving…' : currentStatus.name}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>

      {open && (
        <form
          id={menuId}
          action={(formData) => {
            setOpen(false);
            formAction(formData);
          }}
          className="absolute right-0 z-10 mt-1 min-w-44 rounded-2xl border border-zinc-200/80 bg-white py-1 shadow-pop"
        >
          <p className="px-3 py-1 text-xs font-semibold text-zinc-600">Move to</p>
          <ul>
            {statuses
              .filter((status) => status.id !== currentStatus.id)
              .map((status) => (
                <li key={status.id}>
                  {status.locked ? (
                    <span
                      title={lockedReason}
                      className="flex w-full cursor-not-allowed items-center justify-between gap-2 px-3 py-1.5 text-left text-sm text-zinc-500"
                    >
                      {status.name}
                      <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v6.5h-9z"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="sr-only">(not available: {lockedReason})</span>
                    </span>
                  ) : (
                    <button
                      type="submit"
                      name="statusId"
                      value={status.id}
                      className="block w-full px-3 py-1.5 text-left text-sm text-zinc-900 hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none"
                    >
                      {status.name}
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </form>
      )}

      {state?.error && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {state.error}
        </p>
      )}
    </div>
  );
}
