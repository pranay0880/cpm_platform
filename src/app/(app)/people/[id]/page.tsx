import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canViewPersonActivity } from '@/lib/auth/permissions';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { io } from 'next/cache';
import { ACTIVITY_MAX, ACTIVITY_PAGE, getUserProfile, type UserProfile } from '@/lib/services/profile';
import { ActivityLog, items, ProgressSummary, pts } from '@/components/people/progress';
import { Avatar } from '@/components/people/avatar';
import { AvatarPicker } from '@/components/people/avatar-picker';
import { choosePresetAvatar, removeAvatar, uploadAvatar } from './avatar-actions';
import { setMyEmailNotifications } from './email-actions';
import { EmailToggle } from '@/components/people/email-toggle';
import { emailNotificationsOn } from '@/lib/services/notification-email';
import { emailConfigured } from '@/lib/email/mailer';
import { PRIORITY_LABELS } from '@/lib/tasks/constants';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';
import { StatusLozenge } from '@/components/tasks/status-lozenge';
import { getPersonCredits } from '@/lib/services/credits';

type Props = PageProps<'/people/[id]'>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Profile' };
}

export default function ProfilePage({ params, searchParams }: Props) {
  return (
    <main className="mx-4 mb-6 flex-1 sm:mx-6">
      <Suspense fallback={<p className="card px-6 py-6 text-sm text-zinc-600">Loading profile…</p>}>
        <ProfileView
          id={params.then((value) => value.id)}
          activityLimit={searchParams.then((value) => Number(value.activity) || ACTIVITY_PAGE)}
        />
      </Suspense>
    </main>
  );
}

/**
 * Bar colours follow the status lozenges (grey waiting, blue moving, green finished). Several statuses in one
 * category, like Ready and To Do, get successive shades so each segment can be told apart.
 */
const CATEGORY_SHADES = {
  todo: ['bg-zinc-400', 'bg-zinc-300', 'bg-zinc-200'],
  in_progress: ['bg-blue-500', 'bg-blue-300', 'bg-blue-200'],
  done: ['bg-green-600', 'bg-green-400', 'bg-green-300'],
} as const;

function statusFills(rows: UserProfile['byStatus']): string[] {
  const used = { todo: 0, in_progress: 0, done: 0 };
  return rows.map((row) => {
    const shades = CATEGORY_SHADES[row.category];
    return shades[Math.min(used[row.category]++, shades.length - 1)]!;
  });
}

function StatusSummary({ profile }: { profile: UserProfile }) {
  const total = profile.byStatus.reduce((sum, row) => sum + row.items, 0);
  const fills = statusFills(profile.byStatus);
  return (
    <section aria-labelledby="by-status" className="card px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="by-status" className="text-sm font-semibold text-zinc-900">
          Tickets by status
        </h2>
        <p className="text-sm text-zinc-600 tabular-nums">
          {items(total)} · {pts(profile.stats.openPoints + profile.stats.donePoints)} assigned
        </p>
      </div>
      {total === 0 ? (
        <p className="mt-3 text-sm text-zinc-700">No tickets assigned.</p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-zinc-100">
            {profile.byStatus.map((row, index) =>
              row.items > 0 ? (
                <span
                  key={row.name}
                  className={fills[index]}
                  style={{ width: `${(row.items / total) * 100}%` }}
                />
              ) : null,
            )}
          </div>
          <dl className="mt-4 flex flex-wrap gap-x-12 gap-y-4">
            {profile.byStatus.map((row, index) => (
              <div key={row.name} className="min-w-0">
                <dt className="flex items-center gap-2">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${fills[index]}`} />
                  <StatusLozenge name={row.name} category={row.category} />
                </dt>
                <dd className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-xl font-medium text-zinc-900 tabular-nums">{row.items}</span>
                  <span className="text-xs text-zinc-500 tabular-nums">{pts(row.points)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

function Panel({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  const id = `panel-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="card overflow-hidden">
      <div className="flex items-baseline justify-between gap-3 border-b border-zinc-100 px-5 py-3">
        <h2 id={id} className="text-sm font-semibold text-zinc-900">
          {title}
        </h2>
        {meta && <span className="text-xs text-zinc-500 tabular-nums">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

async function ProfileView({ id, activityLimit }: { id: Promise<string>; activityLimit: Promise<number> }) {
  const viewer = await requireUser();
  const [personId, limit] = await Promise.all([id, activityLimit]);
  await io();
  const now = new Date();
  const profile = await getUserProfile(personId, {
    includeActivity: canViewPersonActivity(viewer, personId),
    activityLimit: limit,
    now,
  });
  if (!profile) {
    notFound();
  }
  const isSelf = viewer.id === profile.id;
  const [emailOn, credits] = await Promise.all([
    isSelf ? emailNotificationsOn(profile.id) : false,
    getPersonCredits(profile.id, 0),
  ]);
  const activity = profile.activity;
  const avatar = <Avatar userId={profile.id} name={profile.name} avatar={profile.avatar} size="xl" />;

  return (
    <div className="space-y-6">
      <section aria-label="Profile" className="card overflow-hidden">
        <div className="relative overflow-hidden bg-gradient-to-r from-brand-700 via-brand-600 to-violet-500 text-white">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_90%_-30%,rgb(255_255_255/0.25),transparent_50%)]"
          />
          <div className="relative flex flex-wrap items-center gap-x-6 gap-y-5 px-5 py-6 sm:px-8">
            <div className="rounded-full bg-white/90 p-1">
              {isSelf ? (
                <AvatarPicker
                  current={profile.avatar}
                  choosePreset={choosePresetAvatar}
                  upload={uploadAvatar}
                  remove={removeAvatar}
                >
                  {avatar}
                </AvatarPicker>
              ) : (
                avatar
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="flex flex-wrap items-center gap-x-2 text-2xl font-semibold">
                {profile.name}
                {isSelf && <span className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-medium">You</span>}
              </h1>
              <p className="mt-1 text-sm text-white/85">
                {profile.jobTitle ?? ROLE_LABELS[profile.role]}
                {profile.jobTitle && <> · {ROLE_LABELS[profile.role]}</>}
              </p>
            </div>
            <dl className="flex divide-x divide-white/25 text-sm">
              <div className="pr-6">
                <dt className="text-white/75">Open items</dt>
                <dd className="mt-0.5 text-2xl font-medium tabular-nums">{profile.stats.open}</dd>
              </div>
              <div className="px-6">
                <dt className="text-white/75">Done</dt>
                <dd className="mt-0.5 text-2xl font-medium tabular-nums">{profile.stats.done}</dd>
              </div>
              <div className="pl-6">
                <dt className="text-white/75">
                  <Link href="/credits" className="hover:text-white hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                    Credit points
                  </Link>
                </dt>
                <dd className="mt-0.5 flex items-baseline gap-2">
                  <span className="text-2xl font-medium tabular-nums">{credits.total}</span>
                  <span className="text-xs text-white/75 tabular-nums">+{credits.thisMonth} this month</span>
                </dd>
              </div>
            </dl>
          </div>
        </div>
        <dl className="grid gap-px border-t border-zinc-100 bg-zinc-100 text-sm sm:grid-cols-3">
          {[
            {
              label: 'Email',
              icon: 'M2.5 4.5h11v7h-11zM2.5 4.5 8 9l5.5-4.5',
              value: (
                <a href={`mailto:${profile.email}`} className="text-brand-800 hover:underline">
                  {profile.email}
                </a>
              ),
            },
            { label: 'Team', icon: 'M5.5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM1.5 13c0-2.2 1.8-4 4-4s4 1.8 4 4M11 7a1.8 1.8 0 1 0 0-3.6M12 9.2c1.5.5 2.5 2 2.5 3.8', value: profile.team ?? '—' },
            { label: 'Reports to', icon: 'M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 14c0-2.8 2.2-5 5-5s5 2.2 5 5', value: profile.managerName ?? '—' },
          ].map((field) => (
            <div key={field.label} className="flex min-w-0 items-center gap-3 bg-white px-5 py-4 sm:px-8">
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d={field.icon} />
                </svg>
              </span>
              <div className="min-w-0">
                <dt className="text-xs text-zinc-500">{field.label}</dt>
                <dd className="truncate text-zinc-900">{field.value}</dd>
              </div>
            </div>
          ))}
        </dl>
        {isSelf && (
          <div className="border-t border-zinc-100 bg-zinc-50/60 px-5 py-3 sm:px-8">
            <EmailToggle on={emailOn} configured={emailConfigured()} save={setMyEmailNotifications} />
          </div>
        )}
      </section>

      <StatusSummary profile={profile} />

      {profile.progress && (
        <div>
          <Panel title="Progress" meta="Last 30 days">
            <div className="px-5 py-5">
              <ProgressSummary progress={profile.progress} whose={isSelf ? 'your' : `${profile.name}’s`} />
            </div>
          </Panel>
        </div>
      )}

      <div className={`grid gap-6 ${activity ? 'lg:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}>
        <Panel title="Assigned work" meta={`${items(profile.openWork.length)} open`}>
          {profile.openWork.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-zinc-600">No open items assigned.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Open items assigned to {profile.name}, highest priority first</caption>
              <thead>
                <tr className="text-left text-xs font-medium">
                  <th scope="col" className="w-10 px-4 py-2">
                    <span className="sr-only">Type</span>
                  </th>
                  <th scope="col" className="px-2 py-2">
                    Item
                  </th>
                  <th scope="col" className="hidden px-2 py-2 md:table-cell">
                    Project
                  </th>
                  <th scope="col" className="px-2 py-2">
                    Status
                  </th>
                  <th scope="col" className="w-12 px-2 py-2 text-center">
                    <abbr title="Priority" className="no-underline">
                      P
                    </abbr>
                  </th>
                  <th scope="col" className="w-12 px-4 py-2 text-right">
                    <abbr title="Story points" className="no-underline">
                      SP
                    </abbr>
                  </th>
                </tr>
              </thead>
              <tbody>
                {profile.openWork.map((item) => (
                  <tr key={item.taskCode} className="border-b border-zinc-100 transition-colors last:border-b-0 hover:bg-zinc-50">
                    <td className="px-4 py-2.5">
                      <TaskTypeIcon type={item.type} />
                    </td>
                    <td className="px-2 py-2.5">
                      <Link href={`/tasks/${item.taskCode}`} className="text-zinc-900 hover:text-brand-800 hover:underline">
                        <span className="mr-2 text-zinc-700">{item.taskCode}</span>
                        {item.title}
                      </Link>
                    </td>
                    <td className="hidden px-2 py-2.5 text-zinc-800 md:table-cell">{item.projectName}</td>
                    <td className="px-2 py-2.5">
                      {item.status && <StatusLozenge name={item.status.name} category={item.status.category} />}
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="flex justify-center" title={PRIORITY_LABELS[item.priority]}>
                        <PriorityIcon priority={item.priority} />
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-zinc-800 tabular-nums">{item.storyPoints ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        {activity && (
          <Panel title="Activity log">
            <div className="max-h-[36rem] overflow-y-auto">
              <ActivityLog
                now={now}
                activity={activity}
                more={
                  profile.activityHasMore
                    ? {
                        href: `?activity=${Math.min(activity.length + ACTIVITY_PAGE * 2, ACTIVITY_MAX)}`,
                        label: 'Show older activity',
                      }
                    : null
                }
              />
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
