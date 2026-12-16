'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { createWorkItem, type CreateState } from '@/app/(app)/create/actions';
import { Field, FormError, SubmitButton, inputClass } from '@/components/forms/field';
import { PRIORITY_LABELS, TASK_PRIORITIES, TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { CREATABLE_TYPES, type CreatableType } from '@/lib/tasks/creatable';
import type { CreateOptions } from '@/lib/services/create-options';

export function WorkItemForm({
  options,
  initialType,
  initialProject,
  currentUserId,
  release = null,
}: {
  options: CreateOptions;
  initialType: CreatableType;
  initialProject: string;
  currentUserId: string;
  /** Set when opened from a release page: the new item joins this release. */
  release?: { projectCode: string; number: number; label: string } | null;
}) {
  const [state, formAction, pending] = useActionState<CreateState | undefined, FormData>(createWorkItem, undefined);
  const values = state?.values ?? {};
  const errors = state?.fieldErrors ?? {};
  const [projectCode, setProjectCode] = useState(values.projectCode ?? initialProject);
  const [type, setType] = useState<CreatableType>(
    CREATABLE_TYPES.find((value) => value === values.type) ?? initialType,
  );
  const isEpic = type === 'epic';
  const epics = options.epics.filter((epic) => epic.projectCode === projectCode);
  // The release only applies while its own project is selected.
  const activeRelease = release && release.projectCode === projectCode ? release : null;
  const cancelHref = release ? `/projects/${release.projectCode}/releases/${release.number}` : '/';

  if (options.projects.length === 0) {
    return (
      <p className="mt-4 text-sm text-zinc-800">
        There are no projects yet.{' '}
        <Link href="/create/project" className="text-brand-800 underline">
          Create a project
        </Link>{' '}
        first.
      </p>
    );
  }

  return (
    <form action={formAction} noValidate className="mt-5 max-w-xl space-y-5">
      <FormError message={state?.error} />
      {activeRelease && (
        <p className="rounded-md border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
          Will be added to release <span className="font-semibold">{activeRelease.label}</span>.
          <input type="hidden" name="releaseNumber" value={activeRelease.number} />
        </p>
      )}
      {release && !activeRelease && (
        <p className="text-sm text-zinc-700">
          Release {release.label} belongs to another project, so this item won’t be added to a release.
        </p>
      )}
      <Field id="projectCode" label="Project" required error={errors.projectCode}>
        {(aria) => (
          <select
            {...aria}
            name="projectCode"
            value={projectCode}
            onChange={(event) => setProjectCode(event.target.value)}
            className={inputClass}
          >
            {options.projects.map((project) => (
              <option key={project.projectCode} value={project.projectCode}>
                {project.name} ({project.projectCode})
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="type" label="Type" required error={errors.type}>
        {(aria) => (
          <select
            {...aria}
            name="type"
            value={type}
            onChange={(event) => setType(event.target.value as CreatableType)}
            className={inputClass}
          >
            {CREATABLE_TYPES.map((value) => (
              <option key={value} value={value}>
                {TASK_TYPE_LABELS[value]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="title" label="Summary" required error={errors.title}>
        {(aria) => <input {...aria} name="title" required defaultValue={values.title} className={inputClass} />}
      </Field>
      <Field id="description" label="Description" error={errors.description}>
        {(aria) => (
          <textarea {...aria} name="description" rows={5} defaultValue={values.description} className={inputClass} />
        )}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="priority" label="Priority" required error={errors.priority}>
          {(aria) => (
            <select {...aria} name="priority" defaultValue={values.priority ?? 'medium'} className={inputClass}>
              {TASK_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {PRIORITY_LABELS[value]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="assigneeId" label="Assignee" error={errors.assigneeId}>
          {(aria) => (
            <select
              {...aria}
              name="assigneeId"
              defaultValue={values.assigneeId ?? currentUserId}
              className={inputClass}
            >
              <option value="">Unassigned</option>
              {options.people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="dueDate"
          label="Due date"
          hint="Optional. The assignee is reminded the day before."
          error={errors.dueDate}
        >
          {(aria) => (
            <input {...aria} type="date" name="dueDate" defaultValue={values.dueDate} className={inputClass} />
          )}
        </Field>
      </div>
      {!isEpic && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="epicId"
            label="Epic"
            hint={epics.length === 0 ? 'This project has no epics yet.' : undefined}
            error={errors.epicId}
          >
            {(aria) => (
              <select
                {...aria}
                key={projectCode}
                name="epicId"
                defaultValue={values.projectCode === projectCode ? (values.epicId ?? '') : ''}
                className={inputClass}
              >
                <option value="">None</option>
                {epics.map((epic) => (
                  <option key={epic.id} value={epic.id}>
                    {epic.taskCode} {epic.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            id="storyPoints"
            label="Estimate (story points)"
            hint="Leave empty if not estimated yet."
            error={errors.storyPoints}
          >
            {(aria) => (
              <input
                {...aria}
                name="storyPoints"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                defaultValue={values.storyPoints}
                className={inputClass}
              />
            )}
          </Field>
        </div>
      )}
      <p className="text-xs text-zinc-600">
        New items start in the backlog with the project’s first status. Plan them into a sprint from the Backlog.
      </p>
      <div className="flex items-center gap-4">
        <SubmitButton pending={pending} label="Create" pendingLabel="Creating…" />
        <Link href={cancelHref} className="text-sm text-zinc-800 underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
