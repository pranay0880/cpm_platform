import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { getUserProfile } from '@/lib/services/profile';
import { formatDateTime } from '@/lib/format';
import { Avatar } from '@/components/people/avatar';
import { AvatarPicker } from '@/components/people/avatar-picker';
import { choosePresetAvatar, removeAvatar, uploadAvatar } from './avatar-actions';
import { PRIORITY_LABELS } from '@/lib/tasks/constants';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';
import { StatusLozenge } from '@/components/tasks/status-lozenge';

type Props = PageProps<'/people/[id]'>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Profile' };
}

export default function ProfilePage({ params }: Props) {
  return (
    <main className="w-full flex-1 bg-white px-6 py-6">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading profile…</p>}>
        <ProfileView id={params.then((value) => value.id)} />
      </Suspense>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-zinc-200 px-4 py-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-zinc-600">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-zinc-900">{value}</dd>
    </div>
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

async function ProfileView({ id }: { id: Promise<string> }) {
  const viewer = await requireUser();
  const profile = await getUserProfile(await id);
  if (!profile) {
    notFound();
  }
  const isSelf = viewer.id === profile.id;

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
          {(profile.team || profile.managerName) && (
            <p className="mt-1 text-xs text-zinc-600">
              {profile.team}
              {profile.team && profile.managerName && ' · '}
              {profile.managerName && <>Manager: {profile.managerName}</>}
            </p>
          )}
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Open items" value={profile.stats.open} />
        <Stat label="In progress" value={profile.stats.inProgress} />
        <Stat label="Open story points" value={profile.stats.openPoints} />
        <Stat label="Done" value={profile.stats.done} />
      </dl>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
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

        <Panel title="Recent activity">
          {profile.activity.length === 0 ? (
            <p className="px-4 py-6 text-sm text-zinc-700">No activity yet.</p>
          ) : (
            <ol className="divide-y divide-zinc-200">
              {profile.activity.map((entry) => (
                <li key={entry.id} className="px-4 py-2.5 text-sm">
                  <p className="text-zinc-800">
                    {entry.verb}{' '}
                    {entry.target.href ? (
                      <Link href={entry.target.href} className="text-brand-800 hover:underline">
                        {entry.target.label}
                      </Link>
                    ) : (
                      <span className="text-zinc-600">{entry.target.label}</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-600">
                    <time dateTime={entry.at.toISOString()}>{formatDateTime(entry.at)}</time>
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
