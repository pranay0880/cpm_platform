import { Suspense } from 'react';
import type React from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import {
  canCreateProject,
  canEditWorkflow,
  canManageReleases,
  canManageScrumMasters,
  canManageTeamsChannel,
} from '@/lib/auth/permissions';
import { getProjectDelivery, type ProjectDelivery } from '@/lib/services/project-delivery';
import { DeadlineForm } from '@/components/projects/deadline-form';
import { ConfirmAction } from '@/components/ui/confirm-action';
import { getProjectStatuses } from '@/lib/services/workflow';
import { canRequireApproval, statusAfterApproval } from '@/lib/tasks/approval';
import { ApprovalStepsForm } from '@/components/projects/approval-steps-form';
import { findPeople } from '@/lib/authx/directory';
import { getProjectRoles, listScrumMasterCandidates } from '@/lib/services/project-roles';
import { getTeamsChannel, teamsSecretConfigured } from '@/lib/services/teams';
import { TEAMS_EVENTS } from '@/lib/teams/events';
import { formatDate, formatDateTime } from '@/lib/format';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { Avatar } from '@/components/people/avatar';
import { TeamsChannelForm } from '@/components/projects/teams-channel-form';
import { ScrumMastersForm } from '@/components/projects/scrum-masters-form';
import {
  disconnectTeams,
  completeProjectAction,
  saveApprovalSteps,
  saveProjectDeadline,
  saveScrumMasters,
  saveTeamsSettings,
  sendTeamsTestMessage,
} from './actions';

type Props = PageProps<'/projects/[code]/settings'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).code} settings` };
}

export default function SettingsPage({ params }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading settings…</p>}>
        <SettingsView code={params.then((value) => value.code)} />
      </Suspense>
    </main>
  );
}

async function SettingsView({ code }: { code: Promise<string> }) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const project = await getProjectRoles(projectCode);
  if (!project) {
    notFound();
  }
  const canChooseScrumMasters = canManageScrumMasters(user);
  const [channel, scrumMasters, candidates, statuses, delivery] = await Promise.all([
    getTeamsChannel(project._id),
    findPeople(project.scrumMasterIds),
    canChooseScrumMasters ? listScrumMasterCandidates() : Promise.resolve([]),
    getProjectStatuses(project._id),
    getProjectDelivery(project._id),
  ]);
  const canEditSteps = canEditWorkflow(user, project);
  const approvalNames = statuses.filter((status) => status.requiresApproval).map((status) => status.name);
  const canManage = canManageTeamsChannel(user, project);
  const listed = project.scrumMasterIds.flatMap((id) => {
    const person = scrumMasters.get(id);
    return person ? [person] : [];
  });

  const closed = delivery?.status === 'closed';
  const teamsTone: Tone = !channel
    ? 'off'
    : channel.unreadable || channel.lastPost?.ok === false
      ? 'warn'
      : channel.enabled
        ? 'ok'
        : 'off';
  const sections: { id: string; icon: keyof typeof ICONS; title: string; status: string; tone: Tone }[] = [
    {
      id: 'scrum-masters',
      icon: 'people',
      title: 'Scrum Masters',
      status: listed.length > 0 ? `${listed.length} assigned` : 'None yet',
      tone: listed.length > 0 ? 'ok' : 'warn',
    },
    ...(delivery
      ? [
          {
            id: 'delivery',
            icon: 'flag' as const,
            title: 'Delivery',
            status: closed ? 'Completed' : delivery.deadline ? `Due ${formatDate(delivery.deadline)}` : 'No deadline',
            tone: (closed ? 'ok' : delivery.deadline ? 'brand' : 'warn') as Tone,
          },
        ]
      : []),
    {
      id: 'workflow',
      icon: 'flow',
      title: 'Workflow and approvals',
      status:
        approvalNames.length > 0
          ? `${approvalNames.length} approval ${approvalNames.length === 1 ? 'step' : 'steps'}`
          : 'No approvals',
      tone: approvalNames.length > 0 ? 'brand' : 'off',
    },
    {
      id: 'teams',
      icon: 'chat',
      title: 'Microsoft Teams',
      status: !channel
        ? 'Not connected'
        : teamsTone === 'warn'
          ? 'Needs attention'
          : channel.enabled
            ? 'Connected'
            : 'Paused',
      tone: teamsTone,
    },
  ];
  const showDanger = Boolean(delivery && !closed && canCreateProject(user));

  return (
    <>
      <p className="text-sm text-zinc-700">{project.name}</p>
      <h1 className="text-2xl font-semibold text-zinc-900">Settings</h1>
      <ProjectTabs projectCode={projectCode} active="settings" />

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        {/* Section menu: jumps to each card and shows where each stands. */}
        <nav aria-label="Settings sections" className="lg:sticky lg:top-6">
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
            {sections.map((section) => (
              <li key={section.id} className="shrink-0">
                <a
                  href={`#${section.id}`}
                  className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-zinc-700 hover:bg-white hover:shadow-tile focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <IconChip icon={section.icon} small />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-zinc-900">{section.title}</span>
                    <span className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[section.tone]}`} />
                      {section.status}
                    </span>
                  </span>
                </a>
              </li>
            ))}
            {showDanger && (
              <li className="shrink-0">
                <a
                  href="#danger"
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <IconChip icon="warn" small danger />
                  Danger zone
                </a>
              </li>
            )}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          <SettingsCard
            id="scrum-masters"
            icon="people"
            title="Scrum Masters"
            summary="The people who run this project's sprints, releases, planning poker and Teams channel."
            status={sections[0]!.status}
            tone={sections[0]!.tone}
            note="They create releases and sprints, start and complete sprints, close work (move it to Done), run planning poker and set up the Teams channel. Their dashboard shows this project. Managers can do all of this in every project."
          >
            {listed.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {listed.map((person) => (
                  <li
                    key={person.id}
                    className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1 pr-3 pl-1 text-sm shadow-tile"
                  >
                    <Avatar userId={person.id} name={person.name} avatar={person.avatar} />
                    <span className="font-medium text-zinc-900">{person.name}</span>
                    {(person.jobTitle ?? person.team) && (
                      <span className="text-xs text-zinc-500">{person.jobTitle ?? person.team}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Callout tone="warn">
                No Scrum Master yet. Until one is chosen, only Managers can run this project’s sprints.
              </Callout>
            )}
            {canChooseScrumMasters ? (
              <div className="mt-5 border-t border-zinc-100 pt-5">
                <ScrumMastersForm
                  key={project.scrumMasterIds.join(',')}
                  candidates={candidates.map((person) => ({
                    id: person.id,
                    name: person.name,
                    hint: person.jobTitle ?? person.team,
                  }))}
                  selectedIds={project.scrumMasterIds}
                  action={saveScrumMasters.bind(null, projectCode)}
                />
              </div>
            ) : (
              <ReadOnly>Only a Manager can change this.</ReadOnly>
            )}
          </SettingsCard>

          {delivery && (
            <DeliverySection
              delivery={delivery}
              status={sections[1]!.status}
              tone={sections[1]!.tone}
              canSetDeadline={canManageReleases(user, project)}
              deadlineAction={saveProjectDeadline.bind(null, projectCode)}
            />
          )}

          <SettingsCard
            id="workflow"
            icon="flow"
            title="Workflow and approvals"
            summary="Choose which statuses need sign-off before work moves on."
            status={sections[delivery ? 2 : 1]!.status}
            tone={sections[delivery ? 2 : 1]!.tone}
            note="A ticket moved into an approval status waits there: a Manager or the project’s Scrum Master approves it (it moves to the next status) or rejects it with a comment (it goes back). The person who sent it can’t approve it themselves. Approvers are notified and see it in Approvals."
          >
            {canEditSteps ? (
              <ApprovalStepsForm
                key={approvalNames.join(',')}
                statuses={statuses.map((status) => ({
                  id: status.id,
                  name: status.name,
                  requiresApproval: status.requiresApproval,
                  disabledReason: canRequireApproval(statuses, status.id)
                    ? null
                    : status.category === 'done'
                      ? 'Done statuses can’t require approval: approval comes before work is closed.'
                      : 'New tickets start here, so it can’t require approval.',
                  approveTo: statusAfterApproval(statuses, status.id)?.name ?? null,
                }))}
                action={saveApprovalSteps.bind(null, projectCode)}
              />
            ) : (
              <>
                <p className="text-sm text-zinc-900">
                  {approvalNames.length > 0
                    ? `Requires approval: ${approvalNames.join(', ')}.`
                    : 'No status requires approval.'}
                </p>
                <ReadOnly>Only a Manager or this project’s Scrum Master can change this.</ReadOnly>
              </>
            )}
          </SettingsCard>

          <SettingsCard
            id="teams"
            icon="chat"
            title="Microsoft Teams channel"
            summary="Post this project's updates to a Teams channel. Personal bell notifications aren't affected."
            status={sections[sections.length - 1]!.status}
            tone={teamsTone}
          >
            <ChannelStatus channel={channel} />
            {canManage ? (
              <div className="mt-5 border-t border-zinc-100 pt-5">
                <TeamsChannelForm
                  key={channel?.updatedAt?.toISOString() ?? 'new'}
                  connected={Boolean(channel)}
                  enabled={channel?.enabled ?? true}
                  events={channel?.events ?? TEAMS_EVENTS.filter((event) => event.defaultOn).map((event) => event.key)}
                  includeSubtasks={channel?.includeSubtasks ?? false}
                  secretConfigured={teamsSecretConfigured()}
                  saveAction={saveTeamsSettings.bind(null, projectCode)}
                  testAction={sendTeamsTestMessage.bind(null, projectCode)}
                  disconnectAction={disconnectTeams.bind(null, projectCode)}
                />
              </div>
            ) : (
              <ReadOnly>
                {channel
                  ? `Posting: ${
                      TEAMS_EVENTS.filter((event) => channel.events.includes(event.key))
                        .map((event) => event.label.toLowerCase())
                        .join(', ') || 'nothing'
                    }. `
                  : ''}
                Only a Manager or this project’s Scrum Master can change this.
              </ReadOnly>
            )}
            {canManage && <SetupSteps open={!channel} />}
          </SettingsCard>

          {showDanger && delivery && (
            <section
              id="danger"
              aria-labelledby="danger-heading"
              className="scroll-mt-6 rounded-2xl border border-red-200 bg-white p-6 shadow-tile"
            >
              <div className="flex flex-wrap items-start gap-4">
                <IconChip icon="warn" danger />
                <div className="min-w-0 flex-1">
                  <h2 id="danger-heading" className="text-base font-bold text-red-900">
                    Danger zone
                  </h2>
                  <p className="mt-0.5 text-sm text-zinc-700">
                    Completing the project closes it and pays its credit points to its Scrum Masters and you. It can’t
                    be undone.
                  </p>
                </div>
                <ConfirmAction
                  label="Complete project"
                  confirmLabel="Yes, complete it"
                  confirmText={`This closes the project and pays its credit points to its Scrum Masters and you. It can’t be undone.${
                    delivery.deadline ? '' : ' No deadline is set, so the deadline credits can’t be earned.'
                  }`}
                  action={completeProjectAction.bind(null, projectCode)}
                />
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

type Tone = 'ok' | 'warn' | 'off' | 'brand';

const TONE_DOT: Record<Tone, string> = {
  ok: 'bg-green-600',
  warn: 'bg-amber-500',
  off: 'bg-zinc-400',
  brand: 'bg-brand-600',
};
const TONE_CHIP: Record<Tone, string> = {
  ok: 'bg-green-50 text-green-900 ring-green-200',
  warn: 'bg-amber-50 text-amber-900 ring-amber-200',
  off: 'bg-zinc-100 text-zinc-700 ring-zinc-200',
  brand: 'bg-brand-50 text-brand-900 ring-brand-200',
};

/** Section icons (16px, stroke). */
const ICONS = {
  people:
    'M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM1.5 13.5c0-2.2 2-4 4.5-4s4.5 1.8 4.5 4M11 7.5a2 2 0 1 0 0-4M12.5 9.7c1.2.5 2 1.6 2 3.8',
  flag: 'M3.5 14V2.5M3.5 3h8l-1.6 2.75L11.5 8.5h-8',
  flow: 'M3 4h4v3H3zM9 9h4v3H9zM5 7v2.5h4',
  chat: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  warn: 'M8 2.5 14 13H2zM8 6.5v3M8 11.3v.2',
} as const;

function IconChip({ icon, small, danger }: { icon: keyof typeof ICONS; small?: boolean; danger?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl ${small ? 'h-8 w-8' : 'h-10 w-10'} ${
        danger ? 'bg-red-50 text-red-700 ring-1 ring-red-200' : 'bg-brand-50 text-brand-800 ring-1 ring-brand-100'
      }`}
    >
      <svg
        width={small ? 15 : 18}
        height={small ? 15 : 18}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ICONS[icon]} />
      </svg>
    </span>
  );
}

/** One settings section: icon, title, one-line summary and status chip on top; an optional longer note; the body. */
function SettingsCard({
  id,
  icon,
  title,
  summary,
  status,
  tone,
  note,
  children,
}: {
  id: string;
  icon: keyof typeof ICONS;
  title: string;
  summary: string;
  status: string;
  tone: Tone;
  note?: string;
  children: React.ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="scroll-mt-6 rounded-2xl border border-zinc-200/70 bg-white p-6 shadow-tile"
    >
      <div className="flex flex-wrap items-start gap-4">
        <IconChip icon={icon} />
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-base font-bold text-zinc-900">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-zinc-700">{summary}</p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${TONE_CHIP[tone]}`}
        >
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[tone]}`} />
          {status}
        </span>
      </div>
      {note && <p className="mt-3 text-xs leading-relaxed text-zinc-600 sm:pl-14">{note}</p>}
      <div className="mt-5 sm:pl-14">{children}</div>
    </section>
  );
}

function Callout({ tone, children }: { tone: 'ok' | 'warn' | 'off'; children: React.ReactNode }) {
  return (
    <p
      className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ring-1 ${
        tone === 'ok'
          ? 'bg-green-50 text-green-950 ring-green-200'
          : tone === 'warn'
            ? 'bg-amber-50 text-amber-950 ring-amber-200'
            : 'bg-zinc-50 text-zinc-800 ring-zinc-200'
      }`}
    >
      {children}
    </p>
  );
}

function ReadOnly({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 flex items-center gap-2 text-xs text-zinc-600">
      <svg
        aria-hidden="true"
        width="12"
        height="12"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        <rect x="3" y="7" width="10" height="7" rx="1.5" />
        <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
      </svg>
      {children}
    </p>
  );
}

/** Deadline and milestones: what the project credit points are measured against. */
function DeliverySection({
  delivery,
  status,
  tone,
  canSetDeadline,
  deadlineAction,
}: {
  delivery: ProjectDelivery;
  status: string;
  tone: Tone;
  canSetDeadline: boolean;
  deadlineAction: Parameters<typeof DeadlineForm>[0]['action'];
}) {
  const closed = delivery.status === 'closed';
  const released = delivery.releases.filter((release) => release.state === 'released').length;
  const total = delivery.releases.length;
  return (
    <SettingsCard
      id="delivery"
      icon="flag"
      title="Delivery"
      summary="The deadline and milestones the project's credit points are measured against."
      status={status}
      tone={tone}
      note="When a Manager completes the project, it earns credits for being delivered within or before the deadline, and for every release released by its target date."
    >
      <dl className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-gradient-to-br from-brand-50 to-white px-4 py-3">
          <dt className="text-xs text-zinc-600">Deadline</dt>
          <dd className="mt-0.5 text-lg font-semibold text-zinc-900">
            {delivery.deadline ? formatDate(delivery.deadline) : 'Not set'}
          </dd>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-gradient-to-br from-sky-50 to-white px-4 py-3">
          <dt className="text-xs text-zinc-600">Milestones released</dt>
          <dd className="mt-0.5 text-lg font-semibold text-zinc-900">
            {total === 0 ? 'None yet' : `${released} of ${total}`}
          </dd>
          {total > 0 && (
            <div aria-hidden="true" className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full rounded-full bg-sky-500" style={{ width: `${(released / total) * 100}%` }} />
            </div>
          )}
        </div>
        <div className="rounded-xl border border-zinc-200 bg-gradient-to-br from-green-50 to-white px-4 py-3">
          <dt className="text-xs text-zinc-600">Status</dt>
          <dd className="mt-0.5 text-lg font-semibold text-zinc-900">
            {closed ? `Completed${delivery.completedAt ? ` ${formatDate(delivery.completedAt)}` : ''}` : 'Active'}
          </dd>
        </div>
      </dl>
      {!closed && canSetDeadline && (
        <div className="mt-5 border-t border-zinc-100 pt-5">
          <DeadlineForm
            key={delivery.deadline?.toISOString() ?? 'none'}
            deadline={delivery.deadline ? delivery.deadline.toISOString().slice(0, 10) : null}
            action={deadlineAction}
          />
        </div>
      )}
      {!closed && !canSetDeadline && <ReadOnly>Only a Manager or this project’s Scrum Master can change it.</ReadOnly>}
      {total > 0 && <p className="mt-3 text-xs text-zinc-600">Mark a release as released on its own page.</p>}
    </SettingsCard>
  );
}

function ChannelStatus({ channel }: { channel: Awaited<ReturnType<typeof getTeamsChannel>> }) {
  if (!channel) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-800 ring-1 ring-zinc-200">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-zinc-400" />
        <span className="font-semibold">Not connected.</span> Nothing is posted to Teams.
      </p>
    );
  }
  const tone = channel.unreadable || channel.lastPost?.ok === false ? 'warn' : channel.enabled ? 'ok' : 'off';
  return (
    <div
      className={`rounded-xl px-4 py-3 text-sm ring-1 ${
        tone === 'warn'
          ? 'bg-amber-50 text-amber-950 ring-amber-200'
          : tone === 'ok'
            ? 'bg-green-50 text-green-950 ring-green-200'
            : 'bg-zinc-50 text-zinc-800 ring-zinc-200'
      }`}
    >
      <p className="flex flex-wrap items-center gap-x-2">
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${tone === 'warn' ? 'bg-amber-500' : tone === 'ok' ? 'bg-green-600' : 'bg-zinc-400'}`}
        />
        <span className="font-semibold">{channel.enabled ? 'Connected' : 'Connected, posting paused'}</span>
        {' · '}
        {channel.webhookHost}
      </p>
      <p className="mt-0.5 text-xs">
        Connected by {channel.connectedBy}
        {channel.connectedAt ? ` on ${formatDateTime(channel.connectedAt)}` : ''}
        {channel.updatedAt && channel.updatedAt.getTime() !== channel.connectedAt?.getTime()
          ? ` · last changed by ${channel.updatedBy} on ${formatDateTime(channel.updatedAt)}`
          : ''}
      </p>
      {channel.unreadable && (
        <p className="mt-1 font-medium">
          The saved webhook URL can’t be read (the server’s TEAMS_WEBHOOK_SECRET is missing or changed). Paste the URL
          again.
        </p>
      )}
      {channel.lastPost && (
        <p className="mt-1 text-xs">
          Last post {formatDateTime(channel.lastPost.at)}:{' '}
          {channel.lastPost.ok ? 'delivered' : <span className="font-medium">failed. {channel.lastPost.message}</span>}
        </p>
      )}
    </div>
  );
}

function SetupSteps({ open }: { open: boolean }) {
  return (
    <details
      open={open}
      className="mt-5 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-3 text-sm text-zinc-800"
    >
      <summary className="cursor-pointer font-semibold text-zinc-900">How to get the webhook URL</summary>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>In Teams, open the project’s channel. Hover over its name and choose ⋯ → Workflows.</li>
        <li>
          Pick the template <span className="font-medium">Send webhook alerts to a channel</span>. Sign in if Teams
          asks, check that the team and channel are right, then choose Add workflow.
        </li>
        <li>Copy the URL Teams shows at the end (it starts with https:// and is long). Then choose Done.</li>
        <li>Paste it above, choose what to post, save, and send a test message.</li>
      </ol>
      <p className="mt-3 text-xs text-zinc-600">
        Treat the URL like a password: anyone who has it can post to the channel. It is stored encrypted and never shown
        again. If it leaks, delete the workflow in Teams and connect a new one. The workflow runs under the account that
        created it, so if that person leaves, create it again from another account.
      </p>
    </details>
  );
}
