import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/lib/auth/dal';
import { canCreateWorkItem } from '@/lib/auth/permissions';
import { getCreateOptions } from '@/lib/services/create-options';
import { ImportForm } from '@/components/import/import-form';

export const metadata: Metadata = { title: 'Import tickets' };

type Query = PageProps<'/create/import'>['searchParams'];

export default function ImportTicketsPage({ searchParams }: PageProps<'/create/import'>) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <h1 className="text-2xl font-bold text-zinc-900">Import tickets</h1>
      <p className="mt-0.5 text-sm text-zinc-600">Create many tickets at once from an Excel file.</p>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading…</p>}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Gate({ searchParams }: { searchParams: Query }) {
  await requireUser();
  if (!canCreateWorkItem()) {
    return <p className="mt-4 text-sm text-zinc-800">You can’t create tickets.</p>;
  }
  const [{ project }, { projects }] = await Promise.all([searchParams, getCreateOptions()]);
  const first = projects.find((item) => item.projectCode === project) ?? projects[0];
  if (!first) {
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
  return <ImportForm key={first.projectCode} projects={projects} initialProject={first.projectCode} />;
}
