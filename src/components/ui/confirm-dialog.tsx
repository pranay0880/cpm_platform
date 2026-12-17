'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * In-app confirmation dialog (replaces the browser's window.confirm). A modal <dialog>: focus moves into it and is
 * trapped there, Escape or a click on the backdrop cancels, and focus returns to the button that opened it.
 * Cancel gets focus first, so Enter never confirms a destructive action by accident.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'danger',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const danger = tone === 'danger';
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> itself, outside its content box.
        if (event.target === event.currentTarget) onCancel();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 shadow-pop backdrop:bg-zinc-900/40 backdrop:backdrop-blur-[2px] open:motion-safe:animate-[confirm-in_150ms_ease-out]"
    >
      <div className="flex gap-4 p-6">
        <span
          aria-hidden="true"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            danger ? 'bg-red-50 text-red-700 ring-1 ring-red-200' : 'bg-brand-50 text-brand-800 ring-1 ring-brand-200'
          }`}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {danger ? (
              <path d="M8 2.5 14 13H2zM8 6.5v3M8 11.3v.2" />
            ) : (
              <path d="M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5v3.5M8 5v.2" />
            )}
          </svg>
        </span>
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-bold text-zinc-900">
            {title}
          </h2>
          <p id={messageId} className="mt-1 text-sm text-zinc-700">
            {message}
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-2 rounded-b-2xl border-t border-zinc-100 bg-zinc-50 px-6 py-3">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            danger
              ? 'bg-red-700 hover:bg-red-800 focus-visible:ring-red-700'
              : 'bg-brand-700 hover:bg-brand-800 focus-visible:ring-brand-700'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
