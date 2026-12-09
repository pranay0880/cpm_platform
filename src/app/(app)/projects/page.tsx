import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { listProjects } from '@/lib/services/board';

export const metadata: Metadata = {
  title: 'Projects',
};

const TEMPLATE_LABELS = { scrum: 'Scrum', kanban: 'Kanban', simple: 'Simple list' } as const;

export default function ProjectsPage() {
  return (
    <main className="w-full flex-1 px-6 py-6">
      <h1 className="text-2xl font-semibold text-zinc-900">Projects</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading projects…</p>}>
        <ProjectList />
      </Suspense>
    </main>
  );
}

async function ProjectList() {
  await requireUser();
  const projects = await listProjects();
  if (projects.length === 0) {
    return <p className="mt-4 text-sm text-zinc-700">No projects yet.</p>;
  }
  return (
    <table className="mt-5 w-full max-w-3xl overflow-hidden rounded-md border border-zinc-200 bg-white text-sm shadow-sm">
      <caption className="sr-only">All projects</caption>
      <thead>
        <tr className="border-b border-zinc-200 text-left text-xs font-semibold text-zinc-600">
          <th scope="col" className="px-4 py-2">Project</th>
          <th scope="col" className="px-4 py-2">Key</th>
          <th scope="col" className="px-4 py-2">Type</th>
          <th scope="col" className="px-4 py-2 text-right">Tasks</th>
        </tr>
      </thead>
      <tbody>
        {projects.map((project) => (
          <tr key={project.projectCode} className="border-b border-zinc-200 last:border-b-0">
            <td className="px-4 py-2.5">
              <Link href={`/projects/${project.projectCode}`} className="text-brand-800 hover:underline">
                {project.name}
              </Link>
            </td>
            <td className="px-4 py-2.5 text-zinc-800">{project.projectCode}</td>
            <td className="px-4 py-2.5 text-zinc-800">{TEMPLATE_LABELS[project.template]}</td>
            <td className="px-4 py-2.5 text-right text-zinc-800">{project.taskCount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
