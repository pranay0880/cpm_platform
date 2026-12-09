'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { createProject, type CreateState } from '@/app/(app)/create/actions';
import { Field, FormError, SubmitButton, inputClass } from '@/components/forms/field';
import { PROJECT_TEMPLATES, type ProjectTemplate } from '@/lib/tasks/constants';

export function ProjectForm({ templateLabels }: { templateLabels: Record<ProjectTemplate, string> }) {
  const [state, formAction, pending] = useActionState<CreateState | undefined, FormData>(createProject, undefined);
  const values = state?.values ?? {};
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="mt-5 max-w-xl space-y-5">
      <FormError message={state?.error} />
      <Field id="name" label="Project name" required error={errors.name}>
        {(aria) => <input {...aria} name="name" required defaultValue={values.name} className={inputClass} />}
      </Field>
      <Field
        id="projectCode"
        label="Project key"
        required
        hint="2–10 capital letters or digits, e.g. HR or WEB2. It can’t be changed later."
        error={errors.projectCode}
      >
        {(aria) => (
          <input
            {...aria}
            name="projectCode"
            required
            maxLength={10}
            autoCapitalize="characters"
            defaultValue={values.projectCode}
            className={`${inputClass} uppercase`}
          />
        )}
      </Field>
      <Field id="template" label="Project type" required error={errors.template}>
        {(aria) => (
          <select {...aria} name="template" defaultValue={values.template ?? 'scrum'} className={inputClass}>
            {PROJECT_TEMPLATES.map((template) => (
              <option key={template} value={template}>
                {templateLabels[template]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="description" label="Description" error={errors.description}>
        {(aria) => (
          <textarea {...aria} name="description" rows={4} defaultValue={values.description} className={inputClass} />
        )}
      </Field>
      <div className="flex items-center gap-4">
        <SubmitButton pending={pending} label="Create project" pendingLabel="Creating…" />
        <Link href="/projects" className="text-sm text-zinc-800 underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
