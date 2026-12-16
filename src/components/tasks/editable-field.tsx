'use client';

import { useActionState, useId, useRef, useState, type ReactNode } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';

type Control =
  | { kind: 'text'; maxLength?: number }
  | { kind: 'number' }
  | { kind: 'date' }
  | { kind: 'textarea'; rows?: number }
  | { kind: 'select'; options: { value: string; label: string }[] };

const controlClass =
  'block w-full rounded-md border border-zinc-400 bg-white px-2 py-1.5 text-sm text-zinc-900 ' +
  'focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700';

/**
 * Shows a value; people who may edit it get an Edit button that swaps in a small form
 * (Save / Cancel, Escape cancels). The form posts one field named `value`.
 */
export function EditableField({
  label,
  value,
  control,
  action,
  canEdit,
  hint,
  children,
}: {
  /** Field name, used in "Edit <label>" and as the control's label. */
  label: string;
  /** Current value as the control expects it. */
  value: string;
  control: Control;
  action: (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;
  canEdit: boolean;
  hint?: string;
  /** How the value is shown when not editing. */
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  // Close after a successful save; keep the form open (with the message) on an error.
  const [state, formAction, pending] = useActionState(async (prev: ActionState | undefined, formData: FormData) => {
    const result = await action(prev, formData);
    if (!result.error) {
      setEditing(false);
    }
    return result;
  }, undefined);
  const editButton = useRef<HTMLButtonElement>(null);
  const controlId = useId();
  const errorId = `${controlId}-error`;

  const stopEditing = () => {
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus());
  };

  if (!editing) {
    return (
      <div className="group flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        {canEdit && (
          <button
            ref={editButton}
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Edit ${label}`}
            title={`Edit ${label}`}
            className="shrink-0 rounded border border-zinc-300 bg-white p-1 text-zinc-800 opacity-0 hover:bg-zinc-100 focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-brand-700 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false" className="block">
              <path
                d="M11 2.5l2.5 2.5L6 12.5H3.5V10z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>
    );
  }

  const describedBy = [state?.error ? errorId : null, hint ? `${controlId}-hint` : null].filter(Boolean).join(' ');
  const shared = {
    id: controlId,
    name: 'value',
    defaultValue: value,
    autoFocus: true,
    'aria-invalid': Boolean(state?.error),
    'aria-describedby': describedBy || undefined,
    className: controlClass,
  };

  return (
    <form
      action={formAction}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          stopEditing();
        }
      }}
      className="space-y-2"
    >
      <label htmlFor={controlId} className="sr-only">
        {label}
      </label>
      {control.kind === 'textarea' ? (
        <textarea {...shared} rows={control.rows ?? 5} />
      ) : control.kind === 'select' ? (
        <select {...shared}>
          {control.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : control.kind === 'date' ? (
        <input {...shared} type="date" className={`${controlClass} max-w-48`} />
      ) : control.kind === 'number' ? (
        <input {...shared} inputMode="numeric" pattern="[0-9]*" maxLength={3} className={`${controlClass} max-w-32`} />
      ) : (
        <input {...shared} maxLength={control.maxLength} />
      )}
      {hint && (
        <p id={`${controlId}-hint`} className="text-xs text-zinc-600">
          {hint}
        </p>
      )}
      {state?.error && (
        <p id={errorId} role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-brand-700 px-3 py-1 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={stopEditing}
          className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
