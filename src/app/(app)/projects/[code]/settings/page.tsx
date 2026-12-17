import { Suspense } from 'react';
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

  return (
    <>
      <p className="text-sm text-zinc-700">{project.name}</p>
      <h1 className="text-2xl font-semibold text-zinc-900">Settings</h1>
      <ProjectTabs projectCode={projectCode} active="settings" />

      <section aria-labelledby="scrum-masters-heading" className="mt-6 max-w-3xl">
        <h2 id="scrum-masters-heading" className="text-base font-semibold text-zinc-900">
          Scrum Masters
        </h2>
        <p className="mt-1 text-sm text-zinc-700">
          Scrum Masters run this project: they create releases and sprints, start and complete sprints, close work
          (move it to Done), run planning poker and set up the Teams channel. Their dashboard shows this project.
          Managers can do all of this in every project.
        </p>
        <p className="mt-3 text-sm text-zinc-900">
          {listed.length > 0 ? (
            <>
              <span className="font-medium">Now:</span> {listed.map((person) => person.name).join(', ')}
            </>
          ) : (
            'No Scrum Master yet. Until one is chosen, only Managers can run this project’s sprints.'
          )}
        </p>
        {canChooseScrumMasters ? (
          <div className="mt-4">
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
          <p className="mt-2 text-sm text-zinc-700">Only a Manager can change this.</p>
        )}
      </section>

      {delivery && (
        <DeliverySection
          delivery={delivery}
          canSetDeadline={canManageReleases(user, project)}
          canComplete={canCreateProject(user)}
          deadlineAction={saveProjectDeadline.bind(null, projectCode)}
          completeAction={completeProjectAction.bind(null, projectCode)}
        />
      )}

      <section aria-labelledby="workflow-heading" className="mt-10 max-w-3xl">
        <h2 id="workflow-heading" className="text-base font-semibold text-zinc-900">
          Workflow and approvals
        </h2>
        <p className="mt-1 text-sm text-zinc-700">
          Mark a status as <span className="font-medium">requires approval</span> when work must be signed off before
          it moves on, for example In Review, budget sign-off or policy review. A ticket moved into it waits there:
          a Manager or the project’s Scrum Master approves it (it moves to the next status) or rejects it with a
          comment (it goes back to where it came from). The person who sent it can’t approve it themselves. Approvers
          are notified and see it in Approvals.
        </p>
        {canEditSteps ? (
          <div className="mt-4">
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
          </div>
        ) : (
          <p className="mt-3 text-sm text-zinc-900">
            {approvalNames.length > 0
              ? `Requires approval: ${approvalNames.join(', ')}.`
              : 'No status requires approval.'}{' '}
            <span className="text-zinc-700">Only a Manager or this project’s Scrum Master can change this.</span>
          </p>
        )}
      </section>

      <section aria-labelledby="teams-heading" className="mt-10 max-w-3xl">
        <h2 id="teams-heading" className="text-base font-semibold text-zinc-900">
          Microsoft Teams channel
        </h2>
        <p className="mt-1 text-sm text-zinc-700">
          Post this project’s updates to a Teams channel, so the team sees new tickets, finished work and sprints
          without opening Project Hub. Personal notifications (the bell) are not affected.
        </p>

        <ChannelStatus channel={channel} />

        {canManage ? (
          <div className="mt-5">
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
          <p className="mt-4 text-sm text-zinc-700">
            {channel
              ? `Posting: ${
                  TEAMS_EVENTS.filter((event) => channel.events.includes(event.key))
                    .map((event) => event.label.toLowerCase())
                    .join(', ') || 'nothing'
                }.`
              : ''}{' '}
            Only a Manager or this project’s Scrum Master can change this.
          </p>
        )}

        {canManage && <SetupSteps open={!channel} />}
      </section>
    </>
  );
}

/** Deadline, milestones and "Complete project": what the project credit points are measured against. */
function DeliverySection({
  delivery,
  canSetDeadline,
  canComplete,
  deadlineAction,
  completeAction,
}: {
  delivery: ProjectDelivery;
  canSetDeadline: boolean;
  canComplete: boolean;
  deadlineAction: Parameters<typeof DeadlineForm>[0]['action'];
  completeAction: Parameters<typeof ConfirmAction>[0]['action'];
}) {
  const closed = delivery.status === 'closed';
  const released = delivery.releases.filter((release) => release.state === 'released').length;
  return (
    <section aria-labelledby="delivery-heading" className="mt-10 max-w-3xl">
      <h2 id="delivery-heading" className="text-base font-semibold text-zinc-900">
        Delivery
      </h2>
      <p className="mt-1 text-sm text-zinc-700">
        The deadline and releases (milestones) decide the project credit points when a Manager completes the
        project: delivered within or before the deadline, and every release released by its target date.
      </p>
      {closed ? (
        <p className="mt-3 rounded-md bg-green-50 px-4 py-3 text-sm text-green-950">
          <span className="font-semibold">Completed</span>
          {delivery.completedAt ? ` on ${formatDate(delivery.completedAt)}` : ''}
          {delivery.deadline ? ` · deadline ${formatDate(delivery.deadline)}` : ''}.
        </p>
      ) : canSetDeadline ? (
        <div className="mt-4">
          <DeadlineForm
            key={delivery.deadline?.toISOString() ?? 'none'}
            deadline={delivery.deadline ? delivery.deadline.toISOString().slice(0, 10) : null}
            action={deadlineAction}
          />
        </div>
      ) : (
        <p className="mt-3 text-sm text-zinc-900">
          Deadline: {delivery.deadline ? formatDate(delivery.deadline) : 'not set'}.{' '}
          <span className="text-zinc-700">Only a Manager or this project’s Scrum Master can change it.</span>
        </p>
      )}
      <p className="mt-4 text-sm text-zinc-900">
        <span className="font-medium">Milestones:</span>{' '}
        {delivery.releases.length === 0
          ? 'no releases yet.'
          : `${released} of ${delivery.releases.length} released. Mark a release as released on its page.`}
      </p>
      {!closed && canComplete && (
        <div className="mt-4">
          <ConfirmAction
            label="Complete project"
            confirmLabel="Yes, complete it"
            confirmText={`This closes the project and pays its credit points to its Scrum Masters and you. It can’t be undone.${
              delivery.deadline ? '' : ' No deadline is set, so the deadline credits can’t be earned.'
            }`}
            action={completeAction}
          />
        </div>
      )}
    </section>
  );
}

function ChannelStatus({ channel }: { channel: Awaited<ReturnType<typeof getTeamsChannel>> }) {
  if (!channel) {
    return (
      <p className="mt-4 rounded-md bg-zinc-50 px-4 py-3 text-sm text-zinc-800">
        <span className="font-semibold">Not connected.</span> Nothing is posted to Teams.
      </p>
    );
  }
  const tone = channel.unreadable || channel.lastPost?.ok === false ? 'warn' : channel.enabled ? 'ok' : 'off';
  return (
    <div
      className={`mt-4 rounded-md px-4 py-3 text-sm ${
        tone === 'warn'
          ? 'bg-amber-50 text-amber-950'
          : tone === 'ok'
            ? 'bg-green-50 text-green-950'
            : 'bg-zinc-50 text-zinc-800'
      }`}
    >
      <p>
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
    <details open={open} className="mt-8 rounded-md border border-zinc-200 px-4 py-3 text-sm text-zinc-800">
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
