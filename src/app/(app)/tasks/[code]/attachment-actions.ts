'use server';

import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { refresh } from 'next/cache';
import { ObjectId } from 'mongodb';
import { requireUser } from '@/lib/auth/dal';
import { canDeleteAttachment } from '@/lib/auth/permissions';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { ActivityDoc, TaskDoc } from '@/lib/db/types';
import { attachmentBucket, type AttachmentMetadata } from '@/lib/services/attachments';
import {
  ALLOWED_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_TASK,
  extensionOf,
  formatBytes,
} from '@/lib/attachments/rules';
import type { ActionState } from './actions';

const GENERIC_ERROR = 'Something went wrong. Please try again.';
const MAX_NAME_LENGTH = 200;

/** Keeps a file name safe to show and to send back in Content-Disposition. */
function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  // eslint-disable-next-line no-control-regex
  return (
    base
      .replace(/[\u0000-\u001f"]/g, '')
      .trim()
      .slice(-MAX_NAME_LENGTH) || 'file'
  );
}

async function logActivity(
  actorId: string,
  task: TaskDoc,
  action: ActivityDoc['action'],
  after: object,
  before: object | null,
) {
  await (await getDb()).collection<Omit<ActivityDoc, '_id'>>(COLLECTIONS.activity).insertOne({
    actorId,
    action,
    entityType: 'task',
    entityId: task._id,
    projectId: task.projectId,
    before: before as Record<string, unknown> | null,
    after: after as Record<string, unknown>,
    at: new Date(),
  });
}

/** Everyone who can see a ticket can attach to it, like comments. Bound: uploadAttachment.bind(null, taskCode). */
export async function uploadAttachment(
  taskCode: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Choose a file to attach.' };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { error: `Files can be up to ${formatBytes(MAX_ATTACHMENT_BYTES)}. This one is ${formatBytes(file.size)}.` };
  }
  const name = cleanFileName(file.name);
  // The type comes from the extension, never from what the browser claims.
  const contentType = ALLOWED_TYPES[extensionOf(name)];
  if (!contentType) {
    return { error: 'This file type isn’t allowed. Use an image, PDF, Office document, text, CSV, JSON or ZIP file.' };
  }

  try {
    const db = await getDb();
    const task = await db.collection<TaskDoc>(COLLECTIONS.tasks).findOne({ taskCode, type: { $exists: true } });
    if (!task) {
      return { error: 'This ticket no longer exists.' };
    }
    const bucket = await attachmentBucket();
    const existing = await db.collection(`attachments.files`).countDocuments({ 'metadata.taskId': task._id });
    if (existing >= MAX_ATTACHMENTS_PER_TASK) {
      return { error: `A ticket can have up to ${MAX_ATTACHMENTS_PER_TASK} attachments. Remove one first.` };
    }

    const metadata: AttachmentMetadata = { taskId: task._id, uploaderId: user.id, contentType };
    const upload = bucket.openUploadStream(name, { metadata });
    await pipeline(Readable.fromWeb(file.stream() as import('node:stream/web').ReadableStream), upload);
    await logActivity(metadata.uploaderId, task, 'task.attachment_added', { attachmentId: upload.id, name }, null);
  } catch (cause) {
    console.error('uploadAttachment failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}

/** The uploader, a Scrum Master or a Manager can remove an attachment. */
export async function deleteAttachment(
  taskCode: string,
  attachmentId: string,
  _prev: ActionState | undefined,
): Promise<ActionState> {
  const user = await requireUser();
  if (!ObjectId.isValid(attachmentId)) {
    return { error: 'This attachment no longer exists.' };
  }

  try {
    const db = await getDb();
    const task = await db.collection<TaskDoc>(COLLECTIONS.tasks).findOne({ taskCode, type: { $exists: true } });
    const bucket = await attachmentBucket();
    const file = task
      ? await bucket.find({ _id: new ObjectId(attachmentId), 'metadata.taskId': task._id }).next()
      : null;
    if (!task || !file) {
      return { error: 'This attachment no longer exists.' };
    }
    const metadata = file.metadata as AttachmentMetadata;
    if (!canDeleteAttachment(user, { uploaderId: metadata.uploaderId })) {
      return { error: 'Only the person who attached it, a Scrum Master or a Manager can remove it.' };
    }
    await bucket.delete(file._id);
    await logActivity(user.id, task, 'task.attachment_removed', {}, { attachmentId: file._id, name: file.filename });
  } catch (cause) {
    console.error('deleteAttachment failed', cause);
    return { error: GENERIC_ERROR };
  }

  refresh();
  return {};
}
