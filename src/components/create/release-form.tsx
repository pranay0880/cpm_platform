'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import type { CreateState } from '@/app/(app)/create/actions';
import { Field, FormError, SubmitButton, inputClass } from '@/components/forms/field';

export function ReleaseForm({
  action,
  projectCode,
  nextLabel,
}: {
  action: (prev: CreateState | undefined, formData: FormData) => Promise<CreateState>;
  projectCode: string;
  /** e.g. "R1" — shown so people know the version number it will get. */
  nextLabel: string;
}) {
  const [state, formAction, pending] = useActionState<CreateState | undefined, FormData>(action, undefined);
  const values = state?.values ?? {};
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="mt-5 max-w-xl space-y-5">
      <FormError message={state?.error} />
      <p className="text-sm text-zinc-800">
        This will be version <span className="font-semibold">{nextLabel}</span>.
      </p>
      <Field id="name" label="Release name" required hint="e.g. MVP, Release 1, Q1 2027" error={errors.name}>
        {(aria) => <input {...aria} name="name" required defaultValue={values.name} className={inputClass} />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="startDate" label="Start date" error={errors.startDate}>
          {(aria) => (
            <input {...aria} type="date" name="startDate" defaultValue={values.startDate} className={inputClass} />
          )}
        </Field>
        <Field id="targetDate" label="Release date" error={errors.targetDate}>
          {(aria) => (
            <input {...aria} type="date" name="targetDate" defaultValue={values.targetDate} className={inputClass} />
          )}
        </Field>
      </div>
      <Field
        id="description"
        label="Description"
        hint="e.g. Dev complete 12/22, QA complete by 12/31"
        error={errors.description}
      >
        {(aria) => (
          <textarea {...aria} name="description" rows={3} defaultValue={values.description} className={inputClass} />
        )}
      </Field>
      <div className="flex items-center gap-4">
        <SubmitButton pending={pending} label="Create release" pendingLabel="Creating…" />
        <Link href={`/projects/${projectCode}`} className="text-sm text-zinc-800 underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
