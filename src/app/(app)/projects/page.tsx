import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { listProjects, type ProjectCard } from '@/lib/services/board';
import { formatDate } from '@/lib/format';
import { Avatar } from '@/components/people/avatar';
import { BarLegend, SegmentedBar } from '@/components/reports/bars';

export const metadata: Metadata = {
  title: 'Projects',
};

const TEMPLATE_LABELS = { scrum: 'Scrum', kanban: 'Kanban', simple: 'Simple list' } as const;
/** Monogram tile colours, picked from the project key so each project keeps its colour. */
const TILE_GRADIENTS = [
  'from-brand-600 to-violet-500',
  'from-teal-500 to-emerald-500',
  'from-sky-500 to-indigo-500',
  'from-amber-500 to-orange-500',
  'from-rose-500 to-pink-500',
  'from-fuchsia-500 to-purple-500',
];
const STATUS_CHIPS: Partial<Record<ProjectCard['status'], { label: string; className: string }>> = {
  closure_requested: { label: 'Closing', className: 'bg-amber-50 text-amber-900 ring-amber-200' },
  closed: { label: 'Completed', className: 'bg-green-50 text-green-900 ring-green-200' },
};

function tileFor(code: string): string {
  const hash = [...code].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return TILE_GRADIENTS[hash % TILE_GRADIENTS.length]!;
}

export default function ProjectsPage() {
  return (
    <main className="w-full flex-1 px-6 py-6">
      <Suspense
        fallback={
          <>
            <h1 className="text-2xl font-bold text-zinc-900">Projects</h1>
            <p className="mt-4 text-sm text-zinc-600">Loading projects…</p>
          </>
        }
      >
        <ProjectList />
      </Suspense>
    </main>
  );
}

async function ProjectList() {
  await requireUser();
  const projects = await listProjects();
  const activeSprints = projects.filter((project) => project.activeSprint).length;
  const open = projects.reduce((sum, project) => sum + project.todo + project.inProgress, 0);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Projects</h1>
          <p className="mt-0.5 text-sm text-zinc-600">Every project is visible to everyone.</p>
        </div>
        {projects.length > 0 && (
          <ul aria-label="Summary" className="flex flex-wrap gap-2 text-xs">
            <li className="rounded-full bg-white px-3 py-1 text-zinc-800 shadow-tile ring-1 ring-zinc-200">
              <span className="text-sm font-bold tabular-nums">{projects.length}</span>{' '}
              {projects.length === 1 ? 'project' : 'projects'}
            </li>
            <li className="rounded-full bg-violet-50 px-3 py-1 text-violet-900 ring-1 ring-violet-200">
              <span className="text-sm font-bold tabular-nums">{activeSprints}</span> active{' '}
              {activeSprints === 1 ? 'sprint' : 'sprints'}
            </li>
            <li className="rounded-full bg-teal-50 px-3 py-1 text-teal-900 ring-1 ring-teal-200">
              <span className="text-sm font-bold tabular-nums">{open}</span> open tickets
            </li>
          </ul>
        )}
      </div>

      {projects.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-white/60 px-4 py-10 text-center text-sm text-zinc-700">
          No projects yet. Use Create → Project to start one.
        </p>
      ) : (
        <>
          <div className="mt-5">
            <BarLegend
              showValues={false}
              segments={[
                { label: 'Done', value: 0, tone: 'done' },
                { label: 'In progress', value: 0, tone: 'progress' },
                { label: 'To do', value: 0, tone: 'todo' },
              ]}
            />
          </div>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <li key={project.projectCode}>
                <ProjectTile project={project} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function ProjectTile({ project }: { project: ProjectCard }) {
  const percent = project.taskCount > 0 ? Math.round((project.done / project.taskCount) * 100) : 0;
  const status = STATUS_CHIPS[project.status];
  const base = `/projects/${project.projectCode}`;
  const extraPeople = project.peopleCount - project.people.length;
  return (
    <article className="group relative flex h-full flex-col rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-tile transition hover:-translate-y-0.5 hover:shadow-card">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-bold text-white shadow-sm ${tileFor(project.projectCode)}`}
        >
          {project.projectCode.slice(0, 3)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold text-zinc-900">
            <Link
              href={base}
              className="after:absolute after:inset-0 after:rounded-2xl hover:text-brand-800 focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-700"
            >
              {project.name}
            </Link>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-700">
              {project.projectCode}
            </span>
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-zinc-700">
              {TEMPLATE_LABELS[project.template]}
            </span>
            {status && (
              <span className={`rounded-full px-2 py-0.5 font-semibold ring-1 ${status.className}`}>
                {status.label}
              </span>
            )}
          </p>
        </div>
      </div>

      {project.description && <p className="mt-3 line-clamp-2 text-sm text-zinc-600">{project.description}</p>}

      <div className="mt-4">
        <p className="flex items-baseline justify-between text-xs text-zinc-600">
          <span>
            <span className="text-base font-bold text-zinc-900 tabular-nums">{project.taskCount}</span>{' '}
            {project.taskCount === 1 ? 'ticket' : 'tickets'}
          </span>
          <span className="font-semibold text-zinc-800">{percent}% done</span>
        </p>
        <SegmentedBar
          className="mt-1.5"
          label={`${project.done} done, ${project.inProgress} in progress, ${project.todo} to do`}
          total={project.taskCount}
          segments={[
            { label: 'Done', value: project.done, tone: 'done' },
            { label: 'In progress', value: project.inProgress, tone: 'progress' },
            { label: 'To do', value: project.todo, tone: 'todo' },
          ]}
        />
      </div>

      <dl className="mt-4 space-y-1.5 text-xs">
        <div className="flex items-center gap-2">
          <dt className="sr-only">Sprint</dt>
          <span aria-hidden="true" className="text-violet-600">
            ▶
          </span>
          <dd className="truncate text-zinc-700">
            {project.activeSprint ? (
              <>
                <span className="font-medium text-zinc-900">{project.activeSprint.name}</span>
                {project.activeSprint.endDate && ` · ends ${formatDate(project.activeSprint.endDate)}`}
              </>
            ) : (
              'No active sprint'
            )}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Deadline</dt>
          <span aria-hidden="true" className="text-amber-600">
            ⚑
          </span>
          <dd className="text-zinc-700">
            {project.deadline ? `Deadline ${formatDate(project.deadline)}` : 'No deadline set'}
          </dd>
        </div>
      </dl>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-zinc-100 pt-4">
        <div className="flex min-w-0 items-center gap-2">
          {project.people.length > 0 ? (
            <>
              <ul aria-label="People with tickets" className="flex -space-x-2">
                {project.people.map((person) => (
                  <li key={person.id} title={person.name} className="rounded-full ring-2 ring-white">
                    <Avatar userId={person.id} name={person.name} avatar={person.avatar} />
                  </li>
                ))}
              </ul>
              {extraPeople > 0 && <span className="text-xs text-zinc-600">+{extraPeople}</span>}
            </>
          ) : (
            <span className="text-xs text-zinc-500">No one assigned yet</span>
          )}
        </div>
        {/* Quick links sit above the card-wide link. */}
        <nav aria-label={`${project.name} pages`} className="relative z-10 flex gap-1">
          {[
            ['Board', `${base}/board`],
            ['Backlog', `${base}/backlog`],
            ['Reports', `${base}/reports`],
          ].map(([label, href]) => (
            <Link
              key={label}
              href={href!}
              className="rounded-lg px-2 py-1 text-xs font-medium text-brand-800 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {project.scrumMasters.length > 0 && (
        <p className="mt-2 truncate text-xs text-zinc-500">
          Scrum Master{project.scrumMasters.length === 1 ? '' : 's'}:{' '}
          {project.scrumMasters.map((person) => person.name).join(', ')}
        </p>
      )}
    </article>
  );
}
