import Link from 'next/link';

const TABS = [
  { key: 'releases', label: 'Releases', path: '' },
  { key: 'backlog', label: 'Backlog', path: '/backlog' },
  { key: 'reports', label: 'Reports', path: '/reports' },
  { key: 'poker', label: 'Planning poker', path: '/poker' },
  { key: 'settings', label: 'Settings', path: '/settings' },
] as const;

export type ProjectTab = (typeof TABS)[number]['key'];

/** Tabs under a project's name: Releases, Backlog, Reports, Planning poker and Settings. */
export function ProjectTabs({ projectCode, active }: { projectCode: string; active: ProjectTab }) {
  return (
    <nav aria-label="Project" className="mt-3 border-b border-zinc-200">
      <ul className="flex gap-1">
        {TABS.map((tab) => {
          const current = tab.key === active;
          return (
            <li key={tab.key}>
              <Link
                href={`/projects/${projectCode}${tab.path}`}
                aria-current={current ? 'page' : undefined}
                className={`-mb-px inline-block border-b-2 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                  current
                    ? 'border-brand-700 font-semibold text-brand-800'
                    : 'border-transparent text-zinc-800 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
