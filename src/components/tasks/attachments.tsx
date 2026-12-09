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

/** Small "Remove" button for one attachment, with a confirm step. */
export function AttachmentRemove({
  action,
  name,
}: {
  action: (prev: ActionState | undefined) => Promise<ActionState>;
  name: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(`Remove “${name}”? This can’t be undone.`)) {
          event.preventDefault();
        }
      }}
      className="shrink-0"
    >
      <button
        type="submit"
        disabled={pending}
        aria-label={`Remove ${name}`}
        className="rounded px-1.5 py-0.5 text-xs text-zinc-700 hover:bg-red-50 hover:text-red-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60"
      >
        {pending ? 'Removing…' : 'Remove'}
      </button>
      {state?.error && (
        <span role="alert" className="ml-2 text-xs text-red-800">
          {state.error}
        </span>
      )}
    </form>
  );
}
