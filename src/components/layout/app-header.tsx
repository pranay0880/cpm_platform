import { Suspense } from 'react';
import Link from 'next/link';
import { requireUser } from '@/lib/auth/dal';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { listOpenSprints, listProjectMenu } from '@/lib/services/releases';
import { logout } from '@/app/(app)/actions';
import { canCreateProject, canCreateWorkItem } from '@/lib/auth/permissions';
import { TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { CREATABLE_TYPES } from '@/lib/tasks/creatable';
import { NavLink } from './nav-link';
import { NavMenu } from './nav-menu';
import { ProfileMenu } from './profile-menu';

/** A project's board is "Sprint"; every other project page is "Projects". */
const BOARD_PATH = '^/projects/[^/]+/board';
const PROJECTS_PATH = '^/projects(?!/[^/]+/board)';

/** Top bar for every signed-in page. Only links to pages that exist. */
export function AppHeader() {
  return (
    <header className="bg-brand-700">
      <div className="flex h-14 items-center gap-6 px-6">
        <Link
          href="/"
          className="rounded text-base font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          AAPMOR Project Hub
        </Link>
        <nav aria-label="Main">
          <ul className="flex items-center gap-1">
            <li>
              {/* NavLink reads the URL (usePathname), so it needs a Suspense boundary under cacheComponents. */}
              <Suspense
                fallback={
                  <Link href="/" className="rounded px-3 py-2 text-sm font-medium text-white hover:bg-brand-900">
                    Dashboard
                  </Link>
                }
              >
                <NavLink href="/">Dashboard</NavLink>
              </Suspense>
            </li>
            <Suspense fallback={null}>
              <PlanningMenus />
            </Suspense>
          </ul>
        </nav>
        <div className="ml-auto">
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

/** Projects dropdown and the Sprint button. Reads data, so it streams in. */
async function PlanningMenus() {
  const user = await requireUser();
  const [projects, sprints] = await Promise.all([listProjectMenu(), listOpenSprints()]);
  const createItems = [
    ...(canCreateProject(user) ? [{ href: '/create/project', label: 'Project' }] : []),
    ...(canCreateWorkItem()
      ? CREATABLE_TYPES.map((type) => ({ href: `/create/work-item?type=${type}`, label: TASK_TYPE_LABELS[type] }))
      : []),
  ];
  const sprintItems = sprints.map((sprint) => ({
    href: `/projects/${sprint.projectCode}/board?sprint=${sprint.id}`,
    label: sprint.name,
    hint: `${sprint.projectName}${sprint.state === 'planned' ? ' · Planned' : ''}`,
  }));

  return (
    <>
      <li>
        <NavMenu
          label="Projects"
          activePattern={PROJECTS_PATH}
          items={projects.map((project) => ({
            href: `/projects/${project.projectCode}`,
            label: project.name,
            hint: project.projectCode,
          }))}
          footer={{ href: '/projects', label: 'All projects' }}
          emptyText="No projects yet."
        />
      </li>
      <li>
        {sprintItems.length === 1 && sprints[0].state === 'active' ? (
          <NavLink href={sprintItems[0].href} activePattern={BOARD_PATH}>
            Sprint
          </NavLink>
        ) : (
          <NavMenu label="Sprint" activePattern={BOARD_PATH} items={sprintItems} emptyText="No open sprints." />
        )}
      </li>
      <li>
        <NavLink href="/backlog">Backlog</NavLink>
      </li>
      {createItems.length > 0 && (
        <li className="ml-2">
          <NavMenu label="Create" activePattern="^/create" items={createItems} emptyText="Nothing to create." />
        </li>
      )}
    </>
  );
}

async function UserMenu() {
  const user = await requireUser();
  return (
    <ProfileMenu
      user={{ id: user.id, name: user.name, email: user.email, roleLabel: ROLE_LABELS[user.role], avatar: user.avatar }}
      signOut={logout}
    />
  );
}
