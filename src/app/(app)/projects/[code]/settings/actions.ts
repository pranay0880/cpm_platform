'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import {
  canCreateProject,
  canEditWorkflow,
  canManageReleases,
  canManageScrumMasters,
  canManageTeamsChannel,
} from '@/lib/auth/permissions';
import { completeProject, setProjectDeadline } from '@/lib/services/project-delivery';
import { CREDIT_RULE_BY_ID } from '@/lib/credits/rules';
import { setApprovalStatuses } from '@/lib/services/workflow';
import { getProjectRoles, setProjectScrumMasters } from '@/lib/services/project-roles';
import { disconnectTeamsChannel, saveTeamsChannel, sendTeamsTest } from '@/lib/services/teams';
import { checkWebhookUrl } from '@/lib/teams/webhook-url';
import { isTeamsEventKey } from '@/lib/teams/events';

export interface TeamsActionState {
  error?: string;
  /** Shown in green, e.g. "Saved." or "Test message sent." */
  message?: string;
}

const GENERIC_ERROR = 'Something went wrong. Please try again.';
const NOT_ALLOWED = 'Only a Manager or this project’s Scrum Master can change the Teams channel.';
const GONE = 'This project no longer exists.';

/** Bound to the project code: saveTeamsSettings.bind(null, projectCode). */
export async function saveTeamsSettings(
  projectCode: string,
  _prev: TeamsActionState | undefined,
  formData: FormData,
): Promise<TeamsActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: GONE };
  }
  if (!canManageTeamsChannel(user, project)) {
    return { error: NOT_ALLOWED };
  }
  const rawUrl = String(formData.get('webhook') ?? '').trim();
  const connected = formData.get('connected') === 'true';
  // When a channel is connected, leaving the URL empty keeps the saved one.
  let webhook: { url: string; host: string } | null = null;
  if (rawUrl || !connected) {
    const checked = checkWebhookUrl(rawUrl);
    if (!checked.ok) {
      return { error: checked.error };
    }
    webhook = { url: checked.url, host: checked.host };
  }
  const events = [...new Set(formData.getAll('event').map(String))].filter(isTeamsEventKey);

  try {
    const error = await saveTeamsChannel({
      projectId: project._id,
      actorId: user.id,
      webhook,
      enabled: formData.get('enabled') === 'on',
      events,
      includeSubtasks: formData.get('includeSubtasks') === 'on',
    });
    if (error) {
      return { error };
    }
  } catch (cause) {
    console.error('saveTeamsSettings failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { message: webhook && !connected ? 'Connected. Send a test message to check it.' : 'Saved.' };
}

export async function sendTeamsTestMessage(projectCode: string): Promise<TeamsActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: GONE };
  }
  if (!canManageTeamsChannel(user, project)) {
    return { error: NOT_ALLOWED };
  }
  try {
    const result = await sendTeamsTest(project, user.id);
    refresh();
    return result.ok
      ? { message: 'Test message sent. It can take a few seconds to appear in the channel.' }
      : { error: result.message ?? 'Teams did not accept the message.' };
  } catch (cause) {
    console.error('sendTeamsTestMessage failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export async function disconnectTeams(projectCode: string): Promise<TeamsActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: GONE };
  }
  if (!canManageTeamsChannel(user, project)) {
    return { error: NOT_ALLOWED };
  }
  try {
    await disconnectTeamsChannel(project._id);
  } catch (cause) {
    console.error('disconnectTeams failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { message: 'Disconnected. Nothing more will be posted to the channel.' };
}

/**
 * Replaces the project's Scrum Masters with the ticked people (Managers only, Q11). Only people who hold the
 * Scrum Master role can be listed. Bound to the project code: saveScrumMasters.bind(null, projectCode).
 */
export async function saveScrumMasters(
  projectCode: string,
  _prev: TeamsActionState | undefined,
  formData: FormData,
): Promise<TeamsActionState> {
  const user = await requireUser();
  if (!canManageScrumMasters(user)) {
    return { error: 'Only a Manager can choose a project’s Scrum Masters.' };
  }
  const ids = formData
    .getAll('scrumMasterId')
    .map(String)
    .filter((id) => id.length > 0 && id.length <= 64);
  try {
    const project = await getProjectRoles(projectCode);
    if (!project) {
      return { error: GONE };
    }
    const saved = await setProjectScrumMasters({ project, actorId: user.id, scrumMasterIds: ids });
    refresh();
    return {
      message:
        saved.length === 0
          ? 'Saved. This project has no Scrum Master now: only Managers can run its sprints.'
          : 'Saved.',
    };
  } catch (cause) {
    console.error('saveScrumMasters failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/**
 * Marks which statuses require approval (§4.2): whoever runs the project. Bound to the project code:
 * saveApprovalSteps.bind(null, projectCode). The form sends one `approvalStatusId` per ticked status.
 */
export async function saveApprovalSteps(
  projectCode: string,
  _prev: TeamsActionState | undefined,
  formData: FormData,
): Promise<TeamsActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: GONE };
  }
  if (!canEditWorkflow(user, project)) {
    return { error: 'Only a Manager or this project’s Scrum Master can change the approval steps.' };
  }
  const ids = formData
    .getAll('approvalStatusId')
    .map(String)
    .filter((id) => id.length > 0 && id.length <= 64);
  try {
    const saved = await setApprovalStatuses({ projectId: project._id, actorId: user.id, statusIds: ids });
    refresh();
    return {
      message:
        saved.length === 0
          ? 'Saved. No status needs approval now.'
          : 'Saved. Tickets in the marked statuses now wait for approval.',
    };
  } catch (cause) {
    console.error('saveApprovalSteps failed', cause);
    return { error: GENERIC_ERROR };
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Sets or clears the project deadline. Whoever runs the project. The form sends `deadline` (yyyy-mm-dd or ''). */
export async function saveProjectDeadline(
  projectCode: string,
  _prev: TeamsActionState | undefined,
  formData: FormData,
): Promise<TeamsActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: GONE };
  }
  if (!canManageReleases(user, project)) {
    return { error: 'Only a Manager or this project’s Scrum Master can set the deadline.' };
  }
  const raw = String(formData.get('deadline') ?? '').trim();
  if (raw && !DAY.test(raw)) {
    return { error: 'Enter a valid date.' };
  }
  try {
    const error = await setProjectDeadline({
      projectId: project._id,
      actorId: user.id,
      deadline: raw ? new Date(`${raw}T00:00:00Z`) : null,
    });
    if (error) {
      return { error };
    }
  } catch (cause) {
    console.error('saveProjectDeadline failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { message: raw ? 'Deadline saved.' : 'Deadline cleared.' };
}

/** Completes the project and pays the project credit points. Managers only. */
export async function completeProjectAction(projectCode: string): Promise<TeamsActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: GONE };
  }
  if (!canCreateProject(user)) {
    return { error: 'Only a Manager can complete a project.' };
  }
  try {
    const result = await completeProject({ projectId: project._id, actorId: user.id });
    if ('error' in result) {
      return { error: result.error };
    }
    refresh();
    const names = result.earned.map((id) => CREDIT_RULE_BY_ID.get(id)?.label.toLowerCase()).filter(Boolean);
    return {
      message: names.length > 0 ? `Project completed. Credits earned: ${names.join(', ')}.` : 'Project completed.',
    };
  } catch (cause) {
    console.error('completeProject failed', cause);
    return { error: GENERIC_ERROR };
  }
}
