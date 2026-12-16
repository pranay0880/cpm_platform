import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canCreateWorkItem } from '@/lib/auth/permissions';
import { getCreateOptions } from '@/lib/services/create-options';
import { getProjectReleases } from '@/lib/services/releases';
import { CREATABLE_TYPES, type CreatableType } from '@/lib/tasks/creatable';
import { WorkItemForm } from '@/components/create/work-item-form';

export const metadata: Metadata = {
  title: 'Create work item',
};

type Query = Promise<Record<string, string | string[] | undefined>>;

export default function CreateWorkItemPage({ searchParams }: PageProps<'/create/work-item'>) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <h1 className="text-2xl font-semibold text-zinc-900">Create work item</h1>
      <p className="mt-1 text-sm text-zinc-700">
        Fields marked <span aria-hidden="true">*</span>
        <span className="sr-only">with an asterisk</span> are required.
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading…</p>}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Gate({ searchParams }: { searchParams: Query }) {
  const user = await requireUser();
  if (!canCreateWorkItem()) {
    return <p className="mt-4 text-sm text-zinc-800">Only Managers and Scrum Masters can create work items.</p>;
  }
  const [query, options] = await Promise.all([searchParams, getCreateOptions()]);
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const type: CreatableType = CREATABLE_TYPES.find((value) => value === first(query.type)) ?? 'story';
  const requestedProject = first(query.project);
  const project =
    options.projects.find((item) => item.projectCode === requestedProject)?.projectCode ??
    options.projects[0]?.projectCode ??
    '';

  // ?release=<number> (from a release page): look it up in the requested project.
  const releaseNumber = Number(first(query.release));
  const releaseSummary =
    project === requestedProject && Number.isInteger(releaseNumber) && releaseNumber > 0
      ? (await getProjectReleases(project))?.releases.find((item) => item.number === releaseNumber)
      : undefined;
  const release = releaseSummary
    ? { projectCode: project, number: releaseSummary.number, label: `${releaseSummary.label} ${releaseSummary.name}` }
    : null;

  return (
    <WorkItemForm
      // A new link from the Create menu (other type, project or release) starts a fresh form.
      key={`${type}-${project}-${release?.number ?? ''}`}
      options={options}
      initialType={type}
      initialProject={project}
      currentUserId={user.id}
      release={release}
    />
  );
}
