'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

export function CommentForm({
  action,
}: {
  action: (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-2">
      <label htmlFor="comment-body" className="sr-only">
        Add a comment
      </label>
      <textarea
        id="comment-body"
        name="body"
        rows={3}
        required
        placeholder="Add a comment…"
        aria-describedby={state?.error ? 'comment-error' : undefined}
        className="block w-full rounded border border-zinc-400 px-3 py-2 text-sm text-zinc-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700"
      />
      {state?.error && (
        <p id="comment-error" role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {pending ? 'Saving…' : 'Save comment'}
      </button>
    </form>
  );
}
