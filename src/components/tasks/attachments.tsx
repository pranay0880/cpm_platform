'use client';

import { useActionState, useId, useRef } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';
import { ACCEPT_ATTRIBUTE, MAX_ATTACHMENT_BYTES, formatBytes } from '@/lib/attachments/rules';

type Action = (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;

/** "Attach file" button: picking a file uploads it straight away. */
export function AttachmentUpload({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const form = useRef<HTMLFormElement>(null);
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  return (
    <form ref={form} action={formAction} className="flex flex-col items-end gap-1">
      <label
        htmlFor={inputId}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-300 px-2 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-700 ${
          pending ? 'pointer-events-none opacity-70' : ''
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M10.5 4.5l-5 5a1.5 1.5 0 0 0 2.1 2.1l5.3-5.3a3 3 0 0 0-4.2-4.2L3.4 7.4a4.5 4.5 0 0 0 6.4 6.4l4.2-4.3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        {pending ? 'Uploading…' : 'Attach file'}
        <input
          id={inputId}
          type="file"
          name="file"
          accept={ACCEPT_ATTRIBUTE}
          disabled={pending}
          aria-describedby={[hintId, state?.error ? errorId : ''].filter(Boolean).join(' ')}
          className="sr-only"
          onChange={(event) => {
            if (event.currentTarget.files?.length) {
              form.current?.requestSubmit();
            }
          }}
        />
      </label>
      <p id={hintId} className="sr-only">
        Up to {formatBytes(MAX_ATTACHMENT_BYTES)}. Images, PDF, Office documents, text, CSV, JSON or ZIP.
      </p>
      {state?.error && (
        <p id={errorId} role="alert" className="max-w-xs text-right text-sm text-red-800">
          {state.error}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {pending ? 'Uploading the file.' : ''}
      </p>
    </form>
  );
}

function TrashIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.7 6.5v4.5M9.3 6.5v4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Trash-can button for one attachment; confirms in an in-app dialog before removing. */
export function AttachmentRemove({
  action,
  name,
}: {
  action: (prev: ActionState | undefined) => Promise<ActionState>;
  name: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = `${titleId}-body`;

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={`Remove ${name}`}
        aria-haspopup="dialog"
        title="Remove"
        className="flex size-7 shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-red-50 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        <TrashIcon />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="m-auto w-full max-w-sm rounded-2xl p-0 shadow-pop backdrop:bg-zinc-900/40"
      >
        <form action={formAction} className="flex gap-4 px-6 py-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
            <TrashIcon size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-semibold text-zinc-900">
              Remove attachment?
            </h2>
            <p id={bodyId} className="mt-1 text-sm text-zinc-700">
              <span className="font-medium break-all text-zinc-900">{name}</span> will be deleted from this ticket. This
              can’t be undone.
            </p>
            {state?.error && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                {state.error}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => dialog.current?.close()}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-red-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {pending ? 'Removing…' : 'Remove'}
              </button>
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}
