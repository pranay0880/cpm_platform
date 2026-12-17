import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canViewPersonActivity } from '@/lib/auth/permissions';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { io } from 'next/cache';
import { ACTIVITY_MAX, ACTIVITY_PAGE, getUserProfile, type UserProfile } from '@/lib/services/profile';
import { ActivityLog, items, ProgressSummary, pts, Stat } from '@/components/people/progress';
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
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading profile…</p>}>
        <ProfileView
          id={params.then((value) => value.id)}
          activityLimit={searchParams.then((value) => Number(value.activity) || ACTIVITY_PAGE)}
        />
      </Suspense>
    </main>
  );
}

function StatusSummary({ profile }: { profile: UserProfile }) {
  const total = profile.stats.open + profile.stats.done;
  return (
    <section aria-labelledby="by-status" className="mt-6">
      <h2 id="by-status" className="text-sm font-semibold text-zinc-900">
        Tickets by status
        <span className="ml-2 font-normal text-zinc-600">
          {items(total)} · {pts(profile.stats.openPoints + profile.stats.donePoints)} assigned
        </span>
      </h2>
      {profile.byStatus.length === 0 ? (
        <p className="mt-2 text-sm text-zinc-700">No tickets assigned.</p>
      ) : (
        <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {profile.byStatus.map((row) => (
            <Stat
              key={row.name}
              label={<StatusLozenge name={row.name} category={row.category} />}
              value={row.items}
              note={pts(row.points)}
            />
          ))}
        </dl>
      )}
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id = `panel-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="rounded-md border border-zinc-200">
      <h2 id={id} className="border-b border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-900">
        {title}
      </h2>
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-5">
        {isSelf ? (
          <AvatarPicker
            current={profile.avatar}
            choosePreset={choosePresetAvatar}
            upload={uploadAvatar}
            remove={removeAvatar}
          >
            <Avatar userId={profile.id} name={profile.name} avatar={profile.avatar} size="xl" />
          </AvatarPicker>
        ) : (
          <Avatar userId={profile.id} name={profile.name} avatar={profile.avatar} size="xl" />
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-zinc-900">
            {profile.name}
            {isSelf && <span className="ml-2 align-middle text-sm font-normal text-zinc-600">(you)</span>}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-800">
            {profile.jobTitle ?? ROLE_LABELS[profile.role]}
            {profile.jobTitle && <span className="text-zinc-600"> · {ROLE_LABELS[profile.role]}</span>}
          </p>
          <p className="mt-0.5 text-sm">
            <a href={`mailto:${profile.email}`} className="text-brand-800 underline">
              {profile.email}
            </a>
          </p>
          {isSelf && <EmailToggle on={emailOn} configured={emailConfigured()} save={setMyEmailNotifications} />}
          <p className="mt-1 text-sm">
            <Link
              href="/credits"
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              <span aria-hidden="true">★</span>
              {credits.total} credit points
              <span className="font-normal text-amber-800">· {credits.thisMonth} this month</span>
            </Link>
          </p>
          {(profile.team || profile.managerName) && (
            <p className="mt-1 text-xs text-zinc-600">
              {profile.team}
              {profile.team && profile.managerName && ' · '}
              {profile.managerName && <>Manager: {profile.managerName}</>}
            </p>
          )}
        </div>
      </div>

      <StatusSummary profile={profile} />

      {profile.progress && (
        <div className="mt-6">
          <Panel title="Progress (last 30 days)">
            <div className="px-4 py-4">
              <ProgressSummary progress={profile.progress} whose={isSelf ? 'your' : `${profile.name}’s`} />
            </div>
          </Panel>
        </div>
      )}

      <div className={`mt-6 grid gap-6 ${activity ? 'lg:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}>
        <Panel title="Assigned work">
          {profile.openWork.length === 0 ? (
            <p className="px-4 py-6 text-sm text-zinc-700">No open items assigned.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Open items assigned to {profile.name}, highest priority first</caption>
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs font-semibold text-zinc-600">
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
                  <tr key={item.taskCode} className="border-b border-zinc-200 last:border-b-0 hover:bg-zinc-50">
                    <td className="px-4 py-2.5">
                      <TaskTypeIcon type={item.type} />
                    </td>
                    <td className="px-2 py-2.5">
                      <Link href={`/tasks/${item.taskCode}`} className="text-brand-800 hover:underline">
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
                    <td className="px-4 py-2.5 text-right text-zinc-800">{item.storyPoints ?? ''}</td>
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
    </>
  );
}
