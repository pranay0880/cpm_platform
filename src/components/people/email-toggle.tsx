'use client';

import { useState, useTransition } from 'react';

/** "Email me about important notifications" on the person's own profile. Saves as soon as it changes. */
export function EmailToggle({
  on,
  configured,
  save,
}: {
  on: boolean;
  /** Whether the server can send email at all. */
  configured: boolean;
  save: (on: boolean) => Promise<string | null>;
}) {
  const [checked, setChecked] = useState(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-2 text-sm">
      <label className="inline-flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            setChecked(next);
            setError(null);
            startTransition(async () => {
              const failed = await save(next);
              if (failed) {
                setChecked(!next);
                setError(failed);
              }
            });
          }}
          className="h-4 w-4 accent-brand-700"
        />
        <span className="text-zinc-900">Email me about important notifications</span>
      </label>
      <p className="ml-6 text-xs text-zinc-600">
        Assigned to you, @mentions, approvals, ready to close, and due or overdue work. Everything else stays in the
        bell.
        {!configured && ' Email sending isn’t set up on the server yet, so nothing is sent for now.'}
      </p>
      {error && (
        <p role="alert" className="ml-6 text-xs text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
