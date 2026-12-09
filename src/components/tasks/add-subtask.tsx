'use client';

import { useActionState, useEffect, useId, useRef, useState } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

/** "+" button next to the Sub-tasks heading; opens a one-line form to add a sub-task. */
export function AddSubtask({
  action,
}: {
  action: (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, undefined);
  const submitted = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const inputId = useId();

  // After a successful add: clear and keep the field open, so several can be added in a row.
  useEffect(() => {
    if (submitted.current && !pending) {
      submitted.current = false;
      if (!state?.error) {
        form.current?.reset();
      }
    }
  }, [pending, state]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        <span aria-hidden="true" className="text-base leading-none">
          +
        </span>
        Add sub-task
      </button>
    );
  }

  return (
    <form
      ref={form}
      action={(formData) => {
        submitted.current = true;
        formAction(formData);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setOpen(false);
        }
      }}
      className="mt-2 space-y-2"
    >
      <label htmlFor={inputId} className="block text-sm font-medium text-zinc-800">
        New sub-task summary
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          name="title"
          autoFocus
          maxLength={200}
          aria-invalid={Boolean(state?.error)}
          aria-describedby={state?.error ? `${inputId}-error` : undefined}
          className="block w-full rounded-md border border-zinc-400 bg-white px-2 py-1.5 text-sm text-zinc-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-md bg-brand-700 px-3 py-1 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {pending ? 'Adding…' : 'Add'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="shrink-0 rounded-md border border-zinc-300 px-3 py-1 text-sm text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          Cancel
        </button>
      </div>
      {state?.error && (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      )}
      <p className="text-xs text-zinc-600">It gets this item’s assignee, priority and sprint.</p>
    </form>
  );
}
