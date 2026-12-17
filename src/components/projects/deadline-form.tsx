'use client';

import { useActionState, useId } from 'react';
import type { TeamsActionState } from '@/app/(app)/projects/[code]/settings/actions';

type FormAction = (prev: TeamsActionState | undefined, formData: FormData) => Promise<TeamsActionState>;

/** The project's deadline (a date; empty clears it). */
export function DeadlineForm({ deadline, action }: { deadline: string | null; action: FormAction }) {
  const [state, save, saving] = useActionState(action, undefined);
  const id = useId();
  return (
    <form action={save} className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-zinc-900">
          Deadline
        </label>
        <input
          id={id}
          type="date"
          name="deadline"
          defaultValue={deadline ?? ''}
          className="mt-1 rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
        />
      </div>
      <button
        type="submit"
        disabled={saving}
        className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {saving ? 'Saving…' : 'Save deadline'}
      </button>
      {state?.error ? (
        <p role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      ) : state?.message ? (
        <p role="status" className="text-sm text-green-800">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
