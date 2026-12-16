'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

/** "Assign to me": sets the ticket's assignee to the signed-in person in one click. */
export function AssignToMe({
  action,
  userId,
}: {
  /** updateTaskField bound to the ticket and the assigneeId field. */
  action: (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;
  userId: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="mt-1">
      <input type="hidden" name="value" value={userId} />
      <button
        type="submit"
        disabled={pending}
        className="rounded text-sm font-medium text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-70"
      >
        {pending ? 'Assigning…' : 'Assign to me'}
      </button>
      {state?.error && (
        <p role="alert" className="mt-1 text-sm text-red-800">
          {state.error}
        </p>
      )}
    </form>
  );
}
