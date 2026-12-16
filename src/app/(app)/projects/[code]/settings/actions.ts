'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { canManageTeamsChannel } from '@/lib/auth/permissions';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc } from '@/lib/db/types';
import { disconnectTeamsChannel, saveTeamsChannel, sendTeamsTest } from '@/lib/services/teams';
import { checkWebhookUrl } from '@/lib/teams/webhook-url';
import { isTeamsEventKey } from '@/lib/teams/events';

export interface TeamsActionState {
  error?: string;
  /** Shown in green, e.g. "Saved." or "Test message sent." */
  message?: string;
}

const GENERIC_ERROR = 'Something went wrong. Please try again.';
const NOT_ALLOWED = 'Only a Manager or Scrum Master can change the Teams channel.';

async function loadProject(projectCode: string) {
  return (await getDb())
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ projectCode, template: { $exists: true } }, { projection: { _id: 1, projectCode: 1, name: 1 } });
}

/** Bound to the project code: saveTeamsSettings.bind(null, projectCode). */
export async function saveTeamsSettings(
  projectCode: string,
  _prev: TeamsActionState | undefined,
  formData: FormData,
): Promise<TeamsActionState> {
  const user = await requireUser();
  if (!canManageTeamsChannel(user)) {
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
    const project = await loadProject(projectCode);
    if (!project) {
      return { error: 'This project no longer exists.' };
    }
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
  if (!canManageTeamsChannel(user)) {
    return { error: NOT_ALLOWED };
  }
  try {
    const project = await loadProject(projectCode);
    if (!project) {
      return { error: 'This project no longer exists.' };
    }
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
  if (!canManageTeamsChannel(user)) {
    return { error: NOT_ALLOWED };
  }
  try {
    const project = await loadProject(projectCode);
    if (!project) {
      return { error: 'This project no longer exists.' };
    }
    await disconnectTeamsChannel(project._id);
  } catch (cause) {
    console.error('disconnectTeams failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { message: 'Disconnected. Nothing more will be posted to the channel.' };
}
