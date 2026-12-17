'use client';

import { useActionState } from 'react';
import type { TeamsActionState } from '@/app/(app)/projects/[code]/settings/actions';

type FormAction = (prev: TeamsActionState | undefined, formData: FormData) => Promise<TeamsActionState>;

export interface WorkflowStatusOption {
  id: string;
  name: string;
  requiresApproval: boolean;
  /** Why it can't be marked (first status, Done status), or null when it can. */
  disabledReason: string | null;
  /** Where Approve would move a ticket from here. */
  approveTo: string | null;
}

/** One checkbox per status: "Requires approval". Shown to whoever runs the project. */
export function ApprovalStepsForm({ statuses, action }: { statuses: WorkflowStatusOption[]; action: FormAction }) {
  const [state, save, saving] = useActionState(action, undefined);

  return (
    <form action={save} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium text-zinc-900">Statuses that require approval</legend>
        <ul className="mt-2 divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {statuses.map((status) => (
            <li key={status.id} className="px-4 py-2.5">
              <label
                className={`flex items-start gap-2 text-sm ${status.disabledReason ? 'text-zinc-500' : 'text-zinc-900'}`}
              >
                <input
                  type="checkbox"
                  name="approvalStatusId"
                  value={status.id}
                  defaultChecked={status.requiresApproval}
                  disabled={Boolean(status.disabledReason)}
                  aria-describedby={`status-note-${status.id}`}
                  className="mt-0.5 h-4 w-4 rounded border-zinc-400 text-brand-700 focus:ring-brand-700"
                />
                <span>
                  <span className="font-medium">{status.name}</span>
                  <span id={`status-note-${status.id}`} className="block text-xs text-zinc-600">
                    {status.disabledReason ??
                      (status.approveTo ? `Approve moves it to ${status.approveTo}.` : 'Approve keeps it here.')}
                  </span>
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
          {saving ? 'Saving…' : 'Save approval steps'}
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
