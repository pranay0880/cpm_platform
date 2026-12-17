'use client';

import { useActionState } from 'react';
import type { TeamsActionState } from '@/app/(app)/projects/[code]/settings/actions';

type FormAction = (prev: TeamsActionState | undefined, formData: FormData) => Promise<TeamsActionState>;

export interface ScrumMasterOption {
  id: string;
  name: string;
  /** e.g. job title or team; helps tell people with similar names apart. */
  hint: string | null;
}

/** Managers tick the people who run this project (only people with the Scrum Master role are offered). */
export function ScrumMastersForm({
  candidates,
  selectedIds,
  action,
}: {
  candidates: ScrumMasterOption[];
  selectedIds: string[];
  action: FormAction;
}) {
  const [state, save, saving] = useActionState(action, undefined);

  if (candidates.length === 0) {
    return (
      <p className="rounded-md bg-zinc-50 px-4 py-3 text-sm text-zinc-800">
        Nobody has the Scrum Master role yet. Give someone the <code className="font-mono">AAP-SPM-SM</code> access
        in AuthX, then pick them here.
      </p>
    );
  }

  return (
    <form action={save} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium text-zinc-900">Scrum Masters of this project</legend>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {candidates.map((person) => (
            <li key={person.id}>
              <label className="flex items-start gap-2 text-sm text-zinc-900">
                <input
                  type="checkbox"
                  name="scrumMasterId"
                  value={person.id}
                  defaultChecked={selectedIds.includes(person.id)}
                  className="mt-0.5 h-4 w-4 rounded border-zinc-400 text-brand-700 focus:ring-brand-700"
                />
                <span>
                  {person.name}
                  {person.hint && <span className="block text-xs text-zinc-600">{person.hint}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {saving ? 'Saving…' : 'Save Scrum Masters'}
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
      </div>
    </form>
  );
}
