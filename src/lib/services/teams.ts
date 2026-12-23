import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { after } from 'next/server';
import type { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ProjectDoc, TaskDoc, TeamsChannelDoc } from '@/lib/db/types';
import { findPeople } from '@/lib/authx/directory';
import { appUrl } from '@/lib/app-url';
import { TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { buildChannelMessage, type ChannelCard } from '@/lib/teams/card';
import type { TeamsEventKey } from '@/lib/teams/events';

/**
 * Posts project events to the project's Microsoft Teams channel through a Teams Workflows webhook
 * ("Send webhook alerts to a channel"). docs/design.md §7.8.
 *
 * - The webhook URL works like a password (anyone with it can post to the channel), so it is stored
 *   encrypted with TEAMS_WEBHOOK_SECRET and never sent to the browser.
 * - Posting runs after the response is sent (next/server after()), and never throws: Teams being slow
 *   or down must not slow down or fail the change that caused the post.
 */

const POST_TIMEOUT_MS = 10_000;
const SECRET_MIN_LENGTH = 32;

async function channels() {
  return (await getDb()).collection<TeamsChannelDoc>(COLLECTIONS.teamsChannels);
}

let indexes: Promise<unknown> | null = null;

function ensureIndexes(): Promise<unknown> {
  indexes ??= channels()
    .then((collection) => collection.createIndex({ projectId: 1 }, { unique: true }))
    .catch((cause) => {
      indexes = null;
      throw cause;
    });
  return indexes;
}

// ---------------------------------------------------------------- encryption

function secretKey(): Buffer | null {
  const secret = process.env.TEAMS_WEBHOOK_SECRET;
  if (!secret || secret.length < SECRET_MIN_LENGTH) {
    return null;
  }
  return createHash('sha256').update(secret).digest();
}

/** Whether TEAMS_WEBHOOK_SECRET is set, so a webhook can be saved and read. */
export function teamsSecretConfigured(): boolean {
  return secretKey() !== null;
}

function encrypt(text: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(
    '.',
  );
}

/** Null when the secret is missing or changed since the URL was saved. */
function decrypt(value: string): string | null {
  const key = secretKey();
  const [version, iv, tag, data] = value.split('.');
  if (!key || version !== 'v1' || !iv || !tag || !data) {
    return null;
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- settings

export interface TeamsChannelView {
  connected: boolean;
  enabled: boolean;
  events: TeamsEventKey[];
  includeSubtasks: boolean;
  webhookHost: string | null;
  /** The saved URL can no longer be read (TEAMS_WEBHOOK_SECRET missing or changed): paste it again. */
  unreadable: boolean;
  connectedBy: string | null;
  connectedAt: Date | null;
  updatedBy: string | null;
  updatedAt: Date | null;
  lastPost: { at: Date; ok: boolean; message: string | null } | null;
}

export async function getTeamsChannel(projectId: ObjectId): Promise<TeamsChannelView | null> {
  const doc = await (await channels()).findOne({ projectId });
  if (!doc) {
    return null;
  }
  const people = await findPeople([doc.connectedBy, doc.updatedBy]);
  return {
    connected: true,
    enabled: doc.enabled,
    events: doc.events,
    includeSubtasks: doc.includeSubtasks,
    webhookHost: doc.webhookHost,
    unreadable: decrypt(doc.webhook) === null,
    connectedBy: people.get(doc.connectedBy)?.name ?? 'Former user',
    connectedAt: doc.connectedAt,
    updatedBy: people.get(doc.updatedBy)?.name ?? 'Former user',
    updatedAt: doc.updatedAt,
    lastPost: doc.lastPost ?? null,
  };
}

/**
 * Saves the channel settings. `webhook` is null to keep the saved URL (the form never shows it again).
 * Returns an error message, or null on success.
 */
export async function saveTeamsChannel(input: {
  projectId: ObjectId;
  actorId: string;
  webhook: { url: string; host: string } | null;
  enabled: boolean;
  events: TeamsEventKey[];
  includeSubtasks: boolean;
}): Promise<string | null> {
  const key = secretKey();
  if (!key) {
    return 'Teams posting is not set up on the server yet (TEAMS_WEBHOOK_SECRET is missing).';
  }
  await ensureIndexes();
  const collection = await channels();
  const now = new Date();
  const settings = {
    enabled: input.enabled,
    events: input.events,
    includeSubtasks: input.includeSubtasks,
    updatedBy: input.actorId,
    updatedAt: now,
  };
  if (input.webhook) {
    await collection.updateOne(
      { projectId: input.projectId },
      {
        $set: { ...settings, webhook: encrypt(input.webhook.url, key), webhookHost: input.webhook.host },
        $unset: { lastPost: '' },
        $setOnInsert: { connectedBy: input.actorId, connectedAt: now },
      },
      { upsert: true },
    );
    return null;
  }
  const updated = await collection.updateOne({ projectId: input.projectId }, { $set: settings });
  return updated.matchedCount === 0 ? 'Paste the webhook URL from the channel’s workflow.' : null;
}

export async function disconnectTeamsChannel(projectId: ObjectId): Promise<void> {
  await (await channels()).deleteOne({ projectId });
}

// ---------------------------------------------------------------- posting

async function deliver(doc: TeamsChannelDoc, card: ChannelCard): Promise<{ ok: boolean; message: string | null }> {
  const url = decrypt(doc.webhook);
  let result: { ok: boolean; message: string | null };
  if (!url) {
    result = { ok: false, message: 'The saved webhook URL can’t be read. Paste it again on the Settings tab.' };
  } else {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(buildChannelMessage(card)),
        signal: AbortSignal.timeout(POST_TIMEOUT_MS),
        redirect: 'error',
        cache: 'no-store',
      });
      result = response.ok
        ? { ok: true, message: null }
        : { ok: false, message: describeFailure(response.status, (await response.text()).slice(0, 200)) };
    } catch (cause) {
      const timedOut = cause instanceof Error && cause.name === 'TimeoutError';
      result = { ok: false, message: timedOut ? 'Teams did not answer within 10 seconds.' : 'Could not reach Teams.' };
    }
  }
  await (
    await channels()
  )
    .updateOne({ _id: doc._id }, { $set: { lastPost: { at: new Date(), ...result } } })
    .catch(() => undefined);
  if (!result.ok) {
    console.error('Teams post failed', doc.projectId.toHexString(), result.message);
  }
  return result;
}

function describeFailure(status: number, body: string): string {
  if (status === 404 || status === 410) {
    return `Teams answered ${status}: the workflow was probably deleted or turned off. Create it again and paste the new URL.`;
  }
  if (status === 401 || status === 403) {
    return `Teams answered ${status}: the workflow refused the message. Check who can trigger it, or create it again.`;
  }
  if (status === 429) {
    return 'Teams answered 429: too many messages in a short time. Later messages will go through.';
  }
  return `Teams answered ${status}${body ? `: ${body}` : '.'}`;
}

/** Sends a test card now (not after the response), so the settings page can show the result. */
export async function sendTeamsTest(
  project: Pick<ProjectDoc, '_id' | 'projectCode' | 'name'>,
  actorId: string,
): Promise<{ ok: boolean; message: string | null }> {
  const doc = await (await channels()).findOne({ projectId: project._id });
  if (!doc) {
    return { ok: false, message: 'Connect a channel first.' };
  }
  const actor = (await findPeople([actorId])).get(actorId)?.name ?? 'Someone';
  const base = await appUrl();
  return deliver(doc, {
    context: `${project.projectCode} · ${project.name}`,
    headline: 'Cadence is connected to this channel',
    title: `${actor} sent this test message. Project updates you chose will appear here.`,
    url: base ? `${base}/projects/${project.projectCode}/board` : null,
  });
}

type TaskRef = Pick<TaskDoc, 'taskCode' | 'title' | 'type'>;

/** What happened, for the channel. */
export type ChannelEvent = { actorId: string; projectId: ObjectId } & (
  | { kind: 'created'; task: TaskRef; assigneeId: string | null }
  /** Several tickets created from a file; `codes` is e.g. "P1-0012 to P1-0040". */
  | { kind: 'imported'; count: number; codes: string }
  | { kind: 'status'; task: TaskRef; from: string; to: string; done: boolean }
  | { kind: 'assigned'; task: TaskRef; to: string | null }
  | { kind: 'comment'; task: TaskRef; excerpt: string }
  | { kind: 'sprint_started' | 'sprint_completed'; sprintName: string; detail: string | null; href: string }
  | { kind: 'poker'; sessionName: string; detail: string; href: string }
  | {
      kind: 'leave_added' | 'leave_removed';
      personId: string;
      /** e.g. "22 Dec – 26 Dec 2026". */
      dates: string;
      /** e.g. "Annual leave: family trip". */
      leave: string;
      /** This project's tickets assigned to them and due during the leave (added only). */
      dueTasks: { taskCode: string; title: string; due: string }[];
      href: string;
    }
);

function eventKey(event: ChannelEvent): TeamsEventKey {
  switch (event.kind) {
    case 'status':
      return event.done ? 'done' : 'status';
    case 'sprint_started':
    case 'sprint_completed':
      return 'sprint';
    case 'imported':
      return 'created';
    case 'leave_added':
    case 'leave_removed':
      return 'leave';
    default:
      return event.kind;
  }
}

/**
 * Posts the event to the project's Teams channel if one is connected and wants this kind of event.
 * Returns at once; the post happens after the response. Never throws.
 */
export function announce(event: ChannelEvent): void {
  const run = () => announceNow(event).catch((cause) => console.error('Teams announce failed', cause));
  try {
    after(run);
  } catch {
    // Outside a request (e.g. a script): post right away instead.
    void run();
  }
}

async function announceNow(event: ChannelEvent): Promise<void> {
  const doc = await (await channels()).findOne({ projectId: event.projectId, enabled: true });
  if (!doc || !doc.events.includes(eventKey(event))) {
    return;
  }
  if ('task' in event && event.task.type === 'subtask' && !doc.includeSubtasks) {
    return;
  }
  const project = await (
    await getDb()
  )
    .collection<ProjectDoc>(COLLECTIONS.projects)
    .findOne({ _id: event.projectId }, { projection: { projectCode: 1, name: 1 } });
  if (!project) {
    return;
  }
  const people = await findPeople([
    event.actorId,
    event.kind === 'created' ? event.assigneeId : null,
    event.kind === 'assigned' ? event.to : null,
    event.kind === 'leave_added' || event.kind === 'leave_removed' ? event.personId : null,
  ]);
  const name = (id: string | null) => (id ? (people.get(id)?.name ?? 'a former user') : 'nobody');
  const actor = name(event.actorId);
  const base = await appUrl();
  const link = (path: string) => (base ? `${base}${path}` : null);
  const context = `${project.projectCode} · ${project.name}`;

  let card: ChannelCard;
  switch (event.kind) {
    case 'created':
      card = {
        context,
        headline: `${actor} created ${TASK_TYPE_LABELS[event.task.type] ?? 'ticket'} ${event.task.taskCode}`,
        title: event.task.title,
        facts: [{ title: 'Assignee', value: event.assigneeId ? name(event.assigneeId) : 'Unassigned' }],
        url: link(`/tasks/${event.task.taskCode}`),
      };
      break;
    case 'imported':
      card = {
        context,
        headline: `${actor} imported ${event.count} tickets`,
        title: event.codes,
        url: link(`/projects/${project.projectCode}/backlog`),
      };
      break;
    case 'status':
      card = {
        context,
        headline: `${actor} moved ${event.task.taskCode} to ${event.to}`,
        title: event.task.title,
        facts: [{ title: 'Status', value: `${event.from} → ${event.to}` }],
        url: link(`/tasks/${event.task.taskCode}`),
      };
      break;
    case 'assigned':
      card = {
        context,
        headline:
          event.to === null
            ? `${actor} unassigned ${event.task.taskCode}`
            : event.to === event.actorId
              ? `${actor} picked up ${event.task.taskCode}`
              : `${actor} assigned ${event.task.taskCode} to ${name(event.to)}`,
        title: event.task.title,
        url: link(`/tasks/${event.task.taskCode}`),
      };
      break;
    case 'comment':
      card = {
        context,
        headline: `${actor} commented on ${event.task.taskCode}`,
        title: event.task.title,
        quote: event.excerpt,
        url: link(`/tasks/${event.task.taskCode}`),
      };
      break;
    case 'sprint_started':
    case 'sprint_completed':
      card = {
        context,
        headline: `${actor} ${event.kind === 'sprint_started' ? 'started' : 'completed'} ${event.sprintName}`,
        title: event.detail,
        url: link(event.href),
      };
      break;
    case 'poker':
      card = {
        context,
        headline: `${actor} started planning poker: ${event.sessionName}`,
        title: `${event.detail} · join to vote`,
        url: link(event.href),
      };
      break;
    case 'leave_added':
    case 'leave_removed': {
      const person = name(event.personId);
      const byOther = event.actorId !== event.personId ? ` (added by ${actor})` : '';
      const shown = event.dueTasks.slice(0, 5);
      card = {
        context,
        headline:
          event.kind === 'leave_added'
            ? `${person} is on leave: ${event.dates}${byOther}`
            : `${actor} removed ${person}’s leave: ${event.dates}`,
        title: event.leave,
        facts:
          event.kind === 'leave_added' && shown.length > 0
            ? [
                ...shown.map((task) => ({ title: `Due ${task.due}`, value: `${task.taskCode} ${task.title}` })),
                ...(event.dueTasks.length > shown.length
                  ? [{ title: 'And', value: `${event.dueTasks.length - shown.length} more due meanwhile` }]
                  : []),
              ]
            : event.kind === 'leave_added'
              ? [{ title: 'Due meanwhile', value: 'Nothing assigned to them' }]
              : undefined,
        url: link(event.href),
      };
      break;
    }
  }
  await deliver(doc, card);
}
