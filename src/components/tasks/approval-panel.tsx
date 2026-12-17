'use client';

import { useActionState, useId, useState } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

type FormAction = (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;

const BUTTON =
  'rounded-md px-3 py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-70';

/**
 * Approve or reject a ticket waiting for approval. Approve takes an optional note; Reject needs a reason, which is
 * posted as a comment so the assignee sees what to change. Shown only to people who may decide.
 */
export function ApprovalDecisionForm({
  approveTo,
  rejectTo,
  approveAction,
  rejectAction,
}: {
  /** Status name Approve moves it to, or null when it stays (last status). */
  approveTo: string | null;
  rejectTo: string;
  approveAction: FormAction;
  rejectAction: FormAction;
}) {
  const [approved, approve, approving] = useActionState(approveAction, undefined);
  const [rejected, reject, rejecting] = useActionState(rejectAction, undefined);
  const [mode, setMode] = useState<'choose' | 'approve' | 'reject'>('choose');
  const commentId = useId();
  const busy = approving || rejecting;
  const error = mode === 'reject' ? rejected?.error : mode === 'approve' ? approved?.error : undefined;

  if (mode === 'choose') {
    return (
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode('approve')}
          className={`${BUTTON} bg-green-700 text-white hover:bg-green-800 focus-visible:ring-green-700`}
        >
          Approve{approveTo ? ` → ${approveTo}` : ''}
        </button>
        <button
          type="button"
          onClick={() => setMode('reject')}
          className={`${BUTTON} border border-red-700 bg-white text-red-800 hover:bg-red-50 focus-visible:ring-red-700`}
        >
          Reject → {rejectTo}
        </button>
      </div>
    );
  }

  const isReject = mode === 'reject';
  return (
    <form action={isReject ? reject : approve} className="mt-3 space-y-2">
      <label htmlFor={commentId} className="block text-sm font-medium text-zinc-900">
        {isReject ? (
          <>
            Why are you rejecting it? <span className="font-normal text-zinc-600">(required, posted as a comment)</span>
          </>
        ) : (
          <>
            Note <span className="font-normal text-zinc-600">(optional, posted as a comment)</span>
          </>
        )}
      </label>
      <textarea
        id={commentId}
        name="comment"
        rows={3}
        maxLength={5000}
        required={isReject}
        autoFocus
        aria-invalid={error ? true : undefined}
        className="block w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-brand-700 focus:outline-none focus:ring-1 focus:ring-brand-700"
      />
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className={
            isReject
              ? `${BUTTON} bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-700`
              : `${BUTTON} bg-green-700 text-white hover:bg-green-800 focus-visible:ring-green-700`
          }
        >
          {busy
            ? 'Saving…'
            : isReject
              ? `Reject and send back to ${rejectTo}`
              : `Approve${approveTo ? ` and move to ${approveTo}` : ''}`}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setMode('choose')}
          className={`${BUTTON} border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 focus-visible:ring-brand-700`}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
