import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { requireUser } from '@/lib/auth/dal';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { listOpenSprints, listProjectMenu } from '@/lib/services/releases';
import { canCreateProject, canCreateWorkItem } from '@/lib/auth/permissions';
import { TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { CREATABLE_TYPES } from '@/lib/tasks/creatable';
import { countUnread } from '@/lib/services/notifications';
import { countApprovalsFor } from '@/lib/services/approvals';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { NavMenu } from './nav-menu';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { ProfileMenu } from './profile-menu';
import { SideLink } from './side-link';
import { NavSection } from './nav-section';
import { SearchPalette } from './search-palette';
import { MobileMenuButton, Sidebar, SidebarProvider } from './sidebar';
import { COLLAPSIBLE_TEXT } from './sidebar-classes';
import { LogoMark } from './logo';

const icon = (path: string) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={path} />
  </svg>
);
const ICONS = {
  dashboard: icon('M2.5 2.5h4.5v5H2.5zM9 2.5h4.5v3H9zM9 7.5h4.5v6H9zM2.5 9.5h4.5v4H2.5z'),
  backlog: icon('M3 4h10M3 8h10M3 12h10'),
  sprint: icon('M8 2.5a5.5 5.5 0 1 0 5.5 5.5M8 5v3l2 1.5'),
  projectList: icon('M8 2 14 5 8 8 2 5zM2 8l6 3 6-3M2 11l6 3 6-3'),
  approvals: icon('M3 8.5 6 11.5 13 4.5M3 14h10'),
  calendar: icon('M2.5 4h11v9.5h-11zM2.5 7h11M5.5 2.5v3M10.5 2.5v3'),
  credits: icon('M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z'),
  access: icon('M8 1.8 2.8 4v3.6c0 3.1 2.2 5.6 5.2 6.6 3-1 5.2-3.5 5.2-6.6V4zM5.8 8l1.6 1.6L10.4 6.6'),
};

/**
 * Signed-in shell: a collapsible sidebar (navigation, sprints, projects) beside the page,
 * with a slim top bar holding the mobile menu button, Create and the profile menu.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <div className="flex flex-1">
        <Sidebar
          brand={
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <LogoMark />
              <span className={`truncate text-[15px] leading-tight font-extrabold text-zinc-900 ${COLLAPSIBLE_TEXT}`}>
                Cadence
                <span className="block text-xs font-medium text-zinc-500">by AAPMOR</span>
              </span>
            </Link>
          }
        >
          <nav aria-label="Main">
            {/* Links read the URL (usePathname), so they need Suspense boundaries under cacheComponents. */}
            <Suspense fallback={null}>
              <ul className="space-y-0.5">
                <li>
                  <SideLink href="/" icon={ICONS.dashboard}>
                    Dashboard
                  </SideLink>
                </li>
                <li>
                  <SideLink href="/backlog" icon={ICONS.backlog}>
                    Backlog
                  </SideLink>
                </li>
              </ul>
              <SidebarLists />
              <ul className="mt-4 space-y-0.5">
                <li>
                  <SideLink href="/calendar" icon={ICONS.calendar}>
                    Calendar
                  </SideLink>
                </li>
                <ApprovalsLink />
                <li>
                  <SideLink href="/credits" icon={ICONS.credits}>
                    Credits
                  </SideLink>
                </li>
                <AccessLink />
              </ul>
            </Suspense>
          </nav>
        </Sidebar>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 items-center justify-end gap-3 px-4 sm:px-6">
            <MobileMenuButton />
            <SearchPalette />
            <Suspense fallback={null}>
              <CreateMenu />
              <Notifications />
              <UserMenu />
            </Suspense>
          </header>
          {children}
        </div>
      </div>
    </SidebarProvider>
  );
}

/** Access page: Admins change it, Managers can look. */
async function AccessLink() {
  const user = await requireUser();
  if (!user.isAdmin && user.role !== 'manager') {
    return null;
  }
  return (
    <li>
      <SideLink href="/access" icon={ICONS.access}>
        Access
      </SideLink>
    </li>
  );
}

/** Approvals inbox, for the people who approve (Managers and Scrum Masters), with how many wait for them. */
async function ApprovalsLink() {
  const user = await requireUser();
  if (user.role !== 'manager' && user.role !== 'scrum_master') {
    return null;
  }
  const waiting = await countApprovalsFor(user).catch(() => 0);
  return (
    <li>
      <SideLink
        href="/approvals"
        icon={ICONS.approvals}
        trailing={
          waiting > 0 ? (
            <>
              {waiting}
              <span className="sr-only"> waiting</span>
            </>
          ) : undefined
        }
      >
        Approvals
      </SideLink>
    </li>
  );
}

/** Open sprints and projects. Reads data, so it streams in. */
async function SidebarLists() {
  await requireUser();
  const [projects, sprints] = await Promise.all([listProjectMenu(), listOpenSprints()]);
  return (
    <>
      <NavSection id="sprints" title="Sprints" icon={ICONS.sprint} activePattern="^/projects/[^/]+/board">
        {sprints.length === 0 ? (
          <p className="px-3 py-1 text-sm text-zinc-500">No open sprints.</p>
        ) : (
          <ul className="space-y-0.5">
            {sprints.map((sprint) => (
              <li key={sprint.id}>
                <SideLink
                  href={`/projects/${sprint.projectCode}/board?sprint=${sprint.id}`}
                  activePattern={`^/projects/${sprint.projectCode}/board`}
                  trailing={sprint.state === 'planned' ? 'Planned' : sprint.projectCode}
                >
                  {sprint.name}
                </SideLink>
              </li>
            ))}
          </ul>
        )}
      </NavSection>

      <NavSection
        id="projects"
        title="Projects"
        icon={ICONS.projectList}
        activePattern="^/projects(?!/[^/]+/board)(/|$)"
      >
        <ul className="space-y-0.5">
          {projects.map((project) => (
            <li key={project.projectCode}>
              <SideLink
                href={`/projects/${project.projectCode}`}
                activePattern={`^/projects/${project.projectCode}(?!/board)(/|$)`}
                trailing={project.projectCode}
              >
                {project.name}
              </SideLink>
            </li>
          ))}
          {/* The full projects table; this section replaces the separate "Projects" link. */}
          <li>
            <SideLink href="/projects" activePattern="^/projects/?$">
              All projects
            </SideLink>
          </li>
        </ul>
      </NavSection>
    </>
  );
}

/** A folder in the brand colour, drawn like the work-item type icons (16 × 16 rounded square). */
function ProjectIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect width="16" height="16" rx="3" fill="#5b4ce0" />
      <path
        d="M3.5 5.2c0-.4.3-.7.7-.7h2.4l1.1 1.2h4.1c.4 0 .7.3.7.7v4.9c0 .4-.3.7-.7.7H4.2c-.4 0-.7-.3-.7-.7z"
        fill="#fff"
      />
    </svg>
  );
}

/** An arrow into a tray, drawn like the work-item type icons. */
function ImportIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect width="16" height="16" rx="3" fill="#15803d" />
      <path
        d="M8 3.5v5M5.8 6.6 8 8.8l2.2-2.2M4 9.5v2.5h8V9.5"
        fill="none"
        stroke="#fff"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

async function CreateMenu() {
  const user = await requireUser();
  const items = [
    ...(canCreateProject(user) ? [{ href: '/create/project', label: 'Project', icon: <ProjectIcon /> }] : []),
    ...(canCreateWorkItem()
      ? CREATABLE_TYPES.map((type) => ({
          href: `/create/work-item?type=${type}`,
          label: TASK_TYPE_LABELS[type],
          icon: <TaskTypeIcon type={type} decorative />,
        }))
      : []),
    ...(canCreateWorkItem()
      ? [{ href: '/create/import', label: 'Import from Excel', icon: <ImportIcon /> }]
      : []),
  ];
  if (items.length === 0) {
    return null;
  }
  return (
    <NavMenu
      label="Create"
      activePattern="^/create"
      items={items}
      emptyText="Nothing to create."
      variant="primary"
      align="right"
    />
  );
}

async function Notifications() {
  const user = await requireUser();
  return <NotificationBell initialCount={await countUnread(user.id)} />;
}

async function UserMenu() {
  const user = await requireUser();
  return (
    <ProfileMenu
      user={{ id: user.id, name: user.name, email: user.email, roleLabel: ROLE_LABELS[user.role], avatar: user.avatar }}
    />
  );
}
