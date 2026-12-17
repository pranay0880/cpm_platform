'use client';

import { useActionState, useEffect, useRef } from 'react';
import type { LeaveActionState } from '@/app/(app)/calendar/actions';
import { LEAVE_TYPE_LABELS, LEAVE_TYPES, MAX_LEAVE_NOTE } from '@/lib/leave/rules';

type FormAction = (prev: LeaveActionState | undefined, formData: FormData) => Promise<LeaveActionState>;

const FIELD =
  'mt-1 block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600';
const LABEL = 'block text-sm font-medium text-zinc-900';

/** Add leave for anyone (informational, no approval). Defaults to the signed-in person. */
export function LeaveForm({
  people,
  defaultPersonId,
  action,
}: {
  people: { id: string; name: string }[];
  defaultPersonId: string;
  action: FormAction;
}) {
  const [state, save, saving] = useActionState(action, undefined);
  const form = useRef<HTMLFormElement>(null);

  // Clear the dates and note after a successful add, keeping the chosen person.
  useEffect(() => {
    if (state?.message && form.current) {
      for (const name of ['start', 'end', 'note']) {
        const field = form.current.elements.namedItem(name);
        if (field instanceof HTMLInputElement) field.value = '';
      }
    }
  }, [state]);

  return (
    <form
      ref={form}
      action={save}
      className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[14rem_10rem_10rem_11rem_1fr_auto] lg:items-end"
    >
      <div>
        <label htmlFor="leave-person" className={LABEL}>
          Who
        </label>
        <select id="leave-person" name="personId" defaultValue={defaultPersonId} className={FIELD} required>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="leave-start" className={LABEL}>
          First day
        </label>
        <input id="leave-start" name="start" type="date" required className={FIELD} />
      </div>
      <div>
        <label htmlFor="leave-end" className={LABEL}>
          Last day <span className="font-normal text-zinc-600">(optional)</span>
        </label>
        <input id="leave-end" name="end" type="date" className={FIELD} aria-describedby="leave-end-hint" />
        <span id="leave-end-hint" className="sr-only">
          Leave empty for a single day.
        </span>
      </div>
      <div>
        <label htmlFor="leave-type" className={LABEL}>
          Type
        </label>
        <select id="leave-type" name="type" defaultValue="annual" className={FIELD}>
          {LEAVE_TYPES.map((type) => (
            <option key={type} value={type}>
              {LEAVE_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="leave-note" className={LABEL}>
          Note <span className="font-normal text-zinc-600">(optional)</span>
        </label>
        <input id="leave-note" name="note" type="text" maxLength={MAX_LEAVE_NOTE} className={FIELD} />
      </div>
      <button
        type="submit"
        disabled={saving}
        className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {saving ? 'Adding…' : 'Add leave'}
      </button>
      <div className="sm:col-span-2 lg:col-span-6">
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
    </form>
  );
}
