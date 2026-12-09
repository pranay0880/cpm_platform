'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import type { CreateState } from '@/app/(app)/create/actions';
import { Field, FormError, SubmitButton, inputClass } from '@/components/forms/field';

export function SprintForm({
  action,
  projectCode,
  releases,
  defaultRelease,
}: {
  action: (prev: CreateState | undefined, formData: FormData) => Promise<CreateState>;
  projectCode: string;
  releases: { number: number; label: string }[];
  defaultRelease?: number;
}) {
  const [state, formAction, pending] = useActionState<CreateState | undefined, FormData>(action, undefined);
  const values = state?.values ?? {};
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="mt-5 max-w-xl space-y-5">
      <FormError message={state?.error} />
      <Field id="releaseNumber" label="Release" required error={errors.releaseNumber}>
        {(aria) => (
          <select
            {...aria}
            name="releaseNumber"
            required
            defaultValue={values.releaseNumber ?? (defaultRelease ? String(defaultRelease) : '')}
            className={inputClass}
          >
            <option value="">Choose a release</option>
            {releases.map((release) => (
              <option key={release.number} value={release.number}>
                {release.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="name" label="Sprint name" hint="Leave empty for “R1 Sprint 2” style naming." error={errors.name}>
        {(aria) => <input {...aria} name="name" maxLength={80} defaultValue={values.name} className={inputClass} />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="startDate" label="Start date" error={errors.startDate}>
          {(aria) => (
            <input {...aria} type="date" name="startDate" defaultValue={values.startDate} className={inputClass} />
          )}
        </Field>
        <Field id="endDate" label="End date" error={errors.endDate}>
          {(aria) => (
            <input {...aria} type="date" name="endDate" defaultValue={values.endDate} className={inputClass} />
          )}
        </Field>
      </div>
      <Field id="goal" label="Sprint goal" error={errors.goal}>
        {(aria) => <textarea {...aria} name="goal" rows={3} defaultValue={values.goal} className={inputClass} />}
      </Field>
      <div className="flex items-center gap-4">
        <SubmitButton pending={pending} label="Create sprint" pendingLabel="Creating…" />
        <Link href={`/projects/${projectCode}/backlog`} className="text-sm text-zinc-800 underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
