import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectBacklog } from '@/lib/services/backlog';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { BacklogList } from '@/components/backlog/backlog-list';
import { toListSections } from '@/components/backlog/to-list-sections';
import { LiveRefresh } from '@/components/projects/live-refresh';
import { getProjectVersion } from '@/lib/services/project-version';

type Props = PageProps<'/projects/[code]/backlog'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).code} backlog` };
}

export default function BacklogPage({ params }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading backlog…</p>}>
        <BacklogView code={params.then((value) => value.code)} />
      </Suspense>
    </main>
  );
}

async function BacklogView({ code }: { code: Promise<string> }) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const [data, version] = await Promise.all([getProjectBacklog(projectCode), getProjectVersion(projectCode)]);
  if (!data) {
    notFound();
  }

  return (
    <>
      <LiveRefresh projectCode={projectCode} version={version} />
      <p className="text-sm text-zinc-700">{data.project.name}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">Backlog</h1>
        {canManageReleases(user, data.project) && (
          <Link
            href={`/projects/${projectCode}/sprints/new`}
            className="rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            Create sprint
          </Link>
        )}
      </div>
      <ProjectTabs projectCode={projectCode} active="backlog" />
      <p className="mt-3 text-sm text-zinc-700">
        Drag items between a sprint and the backlog, or use the <span aria-hidden="true">⋯</span>
        <span className="sr-only">Move</span> menu on a row. Sub-tasks move with their parent.
      </p>
      <div className="mt-2">
        <BacklogList idPrefix={projectCode} sections={toListSections(data, canManageReleases(user, data.project))} />
      </div>
    </>
  );
}
