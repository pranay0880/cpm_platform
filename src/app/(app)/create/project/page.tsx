import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canCreateProject } from '@/lib/auth/permissions';
import { TEMPLATE_LABELS } from '@/lib/projects/defaults';
import { ProjectForm } from '@/components/create/project-form';

export const metadata: Metadata = {
  title: 'Create project',
};

export default function CreateProjectPage() {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <h1 className="text-2xl font-semibold text-zinc-900">Create project</h1>
      <p className="mt-1 text-sm text-zinc-700">
        Fields marked <span aria-hidden="true">*</span>
        <span className="sr-only">with an asterisk</span> are required.
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}

async function Gate() {
  const user = await requireUser();
  if (!canCreateProject(user)) {
    return <p className="mt-4 text-sm text-zinc-800">Only Managers and Scrum Masters can create projects.</p>;
  }
  return <ProjectForm templateLabels={TEMPLATE_LABELS} />;
}
