'use client';

import { useActionState, useState } from 'react';

interface ConfirmState {
  error?: string;
  message?: string;
}

/**
 * A button for a change that can't be undone: the first click asks "Are you sure?" with the consequence, the
 * second runs the action. Shows the action's error or message.
 */
export function ConfirmAction({
  label,
  confirmText,
  confirmLabel,
  action,
  tone = 'primary',
}: {
  label: string;
  /** Shown before running, e.g. what happens and that it can't be undone. */
  confirmText: string;
  confirmLabel: string;
  action: () => Promise<ConfirmState>;
  tone?: 'primary' | 'danger';
}) {
  const [state, run, running] = useActionState(async () => action(), undefined);
  const [asking, setAsking] = useState(false);
  const solid =
    tone === 'danger'
      ? 'bg-red-700 hover:bg-red-800 focus-visible:ring-red-700'
      : 'bg-brand-700 hover:bg-brand-800 focus-visible:ring-brand-700';
  const button = `rounded-md px-4 py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-70`;

  return (
    <div className="space-y-2">
      {asking ? (
        <form action={run} className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 px-4 py-3">
          <p className="text-sm text-zinc-900">{confirmText}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={running} className={`${button} ${solid} text-white`}>
              {running ? 'Working…' : confirmLabel}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className={`${button} border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 focus-visible:ring-brand-700`}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className={`${button} ${solid} text-white`}>
          {label}
        </button>
      )}
      {state?.error ? (
        <p role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      ) : state?.message ? (
        <p role="status" className="text-sm text-green-800">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
