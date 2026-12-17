import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { listProjectMenu } from '@/lib/services/releases';
import { getProjectBacklog } from '@/lib/services/backlog';
import { BacklogList } from '@/components/backlog/backlog-list';
import { toListSections } from '@/components/backlog/to-list-sections';
import { LiveRefresh } from '@/components/projects/live-refresh';
import { getAllProjectsVersion } from '@/lib/services/project-version';

export const metadata: Metadata = {
  title: 'Backlog',
};

export default function AllBacklogsPage() {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <h1 className="text-2xl font-semibold text-zinc-900">Backlog</h1>
      <p className="mt-1 text-sm text-zinc-700">
        Every project’s open sprints and backlog. Drag items between a sprint and the backlog of the same project, or
        use the <span aria-hidden="true">⋯</span>
        <span className="sr-only">Move</span> menu on a row.
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading backlogs…</p>}>
        <AllBacklogs />
      </Suspense>
    </main>
  );
}

async function AllBacklogs() {
  const user = await requireUser();
  const projects = await listProjectMenu();
  const [backlogs, version] = await Promise.all([
    Promise.all(projects.map((project) => getProjectBacklog(project.projectCode))).then((list) =>
      list.filter((backlog) => backlog !== null),
    ),
    getAllProjectsVersion(),
  ]);
  if (backlogs.length === 0) {
    return <p className="mt-4 text-sm text-zinc-700">No projects yet.</p>;
  }

  return (
    <div className="mt-4 space-y-8">
      {/* Picks up other people's changes in any project every 30 s. */}
      <LiveRefresh projectCode={null} version={version} />
      {backlogs.map((backlog) => (
        <section key={backlog.project.projectCode} aria-labelledby={`project-${backlog.project.projectCode}`}>
          <div className="flex items-baseline gap-3 border-b border-zinc-200 pb-1">
            <h2 id={`project-${backlog.project.projectCode}`} className="text-lg font-semibold text-zinc-900">
              {backlog.project.name}
            </h2>
            <span className="text-sm text-zinc-700">{backlog.project.projectCode}</span>
            <Link
              href={`/projects/${backlog.project.projectCode}/backlog`}
              className="ml-auto text-sm text-brand-800 hover:underline"
            >
              Open project backlog
            </Link>
          </div>
          <div className="mt-2">
            <BacklogList
              idPrefix={backlog.project.projectCode}
              sections={toListSections(backlog, canManageReleases(user, backlog.project))}
              headingLevel={3}
            />
          </div>
        </section>
      ))}
    </div>
  );
}
