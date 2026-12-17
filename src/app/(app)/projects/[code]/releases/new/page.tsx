import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectReleases } from '@/lib/services/releases';
import { ReleaseForm } from '@/components/create/release-form';
import { createRelease } from './actions';

type Props = PageProps<'/projects/[code]/releases/new'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `New release · ${(await params).code}` };
}

export default function NewReleasePage({ params }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading…</p>}>
        <NewRelease code={params.then((value) => value.code)} />
      </Suspense>
    </main>
  );
}

async function NewRelease({ code }: { code: Promise<string> }) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const data = await getProjectReleases(projectCode);
  if (!data) {
    notFound();
  }
  const nextNumber = Math.max(0, ...data.releases.map((release) => release.number)) + 1;

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-zinc-700">
        <Link href={`/projects/${projectCode}`} className="hover:underline">
          {data.project.name} / Releases
        </Link>
      </nav>
      <h1 className="text-2xl font-semibold text-zinc-900">Create release</h1>
      {canManageReleases(user, data.project) ? (
        <>
          <p className="mt-1 text-sm text-zinc-700">
            Fields marked <span aria-hidden="true">*</span>
            <span className="sr-only">with an asterisk</span> are required.
          </p>
          <ReleaseForm
            action={createRelease.bind(null, projectCode)}
            projectCode={projectCode}
            nextLabel={`R${nextNumber}`}
          />
        </>
      ) : (
        <p className="mt-4 text-sm text-zinc-800">Only a Manager or this project’s Scrum Master can create releases.</p>
      )}
    </>
  );
}
