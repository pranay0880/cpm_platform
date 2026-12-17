import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectReleases } from '@/lib/services/releases';
import { SprintForm } from '@/components/create/sprint-form';
import { createSprint } from './actions';

type Props = PageProps<'/projects/[code]/sprints/new'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `New sprint · ${(await params).code}` };
}

export default function NewSprintPage({ params }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading…</p>}>
        <NewSprint code={params.then((value) => value.code)} />
      </Suspense>
    </main>
  );
}

async function NewSprint({ code }: { code: Promise<string> }) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const data = await getProjectReleases(projectCode);
  if (!data) {
    notFound();
  }
  const open = data.releases.filter((release) => release.state !== 'released');
  // Default to the active release, else the latest open one.
  const defaultRelease = (open.find((release) => release.state === 'active') ?? open.at(-1))?.number;

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-zinc-700">
        <Link href={`/projects/${projectCode}/backlog`} className="hover:underline">
          {data.project.name} / Backlog
        </Link>
      </nav>
      <h1 className="text-2xl font-semibold text-zinc-900">Create sprint</h1>
      {!canManageReleases(user, data.project) ? (
        <p className="mt-4 text-sm text-zinc-800">Only a Manager or this project’s Scrum Master can create sprints.</p>
      ) : open.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-800">
          A sprint belongs to a release, and this project has no open release.{' '}
          <Link href={`/projects/${projectCode}/releases/new`} className="text-brand-800 underline">
            Create a release first
          </Link>
          .
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-zinc-700">
            Fields marked <span aria-hidden="true">*</span>
            <span className="sr-only">with an asterisk</span> are required. New sprints start as planned.
          </p>
          <SprintForm
            action={createSprint.bind(null, projectCode)}
            projectCode={projectCode}
            releases={open.map((release) => ({ number: release.number, label: `${release.label} ${release.name}` }))}
            defaultRelease={defaultRelease}
          />
        </>
      )}
    </>
  );
}
