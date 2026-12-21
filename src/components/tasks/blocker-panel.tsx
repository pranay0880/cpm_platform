'use client';

import { useActionState, useId, useState } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

type FormAction = (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;

const BUTTON =
  'rounded-md px-3 py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-70';

/**
 * The ticket's blocker: who raised it, since when and why, with Resolve; or, when nothing blocks it, a
 * quiet "Flag as blocked" button that asks for the reason (not shown on done tickets). Anyone can do either.
 */
export function BlockerPanel({
  blocked,
  slaHours,
  blockAction,
  resolveAction,
}: {
  /** `since` is preformatted on the server (company time zone). */
  blocked: { reason: string; byName: string | null; since: string; overdue: boolean } | null;
  slaHours: number;
  blockAction: FormAction;
  resolveAction: () => Promise<ActionState>;
}) {
  const [blockState, block, blocking] = useActionState(blockAction, undefined);
  const [resolveState, resolve, resolving] = useActionState(async () => resolveAction(), undefined);
  const [open, setOpen] = useState(false);
  const reasonId = useId();

  if (blocked) {
    return (
      <section
        aria-label="Blocker"
        className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-950"
      >
        <p>
          <span className="font-semibold">Blocked</span>
          {blocked.byName ? ` · raised by ${blocked.byName}` : ''} on {blocked.since}
          {blocked.overdue ? <span className="font-semibold"> · past the {slaHours}-hour target</span> : null}
        </p>
        <p className="mt-1 whitespace-pre-line">“{blocked.reason}”</p>
        <form action={resolve} className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={resolving}
            className={`${BUTTON} bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-700`}
          >
            {resolving ? 'Resolving…' : 'Resolve blocker'}
          </button>
          <span className="text-xs">Resolving someone else’s blocker within {slaHours} hours earns credit points.</span>
          {resolveState?.error && (
            <p role="alert" className="w-full text-sm text-red-800">
              {resolveState.error}
            </p>
          )}
        </form>
      </section>
    );
  }

  if (!open) {
    return (
      <div className="mt-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Something outside this ticket is stopping the work"
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M3.5 14V2.5M3.5 3h8l-1.8 3 1.8 3h-8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Flag as blocked
        </button>
      </div>
    );
  }

  return (
    <form action={block} className="mt-3 max-w-xl space-y-2 rounded-md border border-zinc-200 px-4 py-3">
      <label htmlFor={reasonId} className="block text-sm font-medium text-zinc-900">
        What is blocking it?
      </label>
      <textarea
        id={reasonId}
        name="reason"
        rows={2}
        required
        minLength={3}
        maxLength={500}
        autoFocus
        className="block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
      />
      <p className="text-xs text-zinc-600">The assignee and followers are notified.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={blocking}
          className={`${BUTTON} bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-700`}
        >
          {blocking ? 'Saving…' : 'Mark as blocked'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={`${BUTTON} border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 focus-visible:ring-brand-700`}
        >
          Cancel
        </button>
        {blockState?.error && (
          <p role="alert" className="text-sm text-red-800">
            {blockState.error}
          </p>
        )}
      </div>
    </form>
  );
}
