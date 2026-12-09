import 'server-only';
import { GridFSBucket, ObjectId } from 'mongodb';
import { getDb } from '@/lib/db/mongo';
import { peopleById, type PersonRef } from '@/lib/services/tasks';

/** GridFS bucket name: files live in attachments.files / attachments.chunks. */
const BUCKET_NAME = 'attachments';

export interface AttachmentMetadata {
  taskId: ObjectId;
  /** AuthX EmpId. */
  uploaderId: string;
  contentType: string;
}

export interface AttachmentSummary {
  id: string;
  name: string;
  size: number;
  contentType: string;
  uploadedAt: Date;
  uploader: PersonRef | null;
}

export async function attachmentBucket(): Promise<GridFSBucket> {
  return new GridFSBucket(await getDb(), { bucketName: BUCKET_NAME });
}

/** The task's attachments, newest first. */
export async function listAttachments(taskId: string): Promise<AttachmentSummary[]> {
  const bucket = await attachmentBucket();
  const files = await bucket
    .find({ 'metadata.taskId': new ObjectId(taskId) })
    .sort({ uploadDate: -1 })
    .toArray();
  if (files.length === 0) {
    return [];
  }
  const userById = await peopleById(files.map((file) => (file.metadata as AttachmentMetadata).uploaderId));

  return files.map((file) => {
    const metadata = file.metadata as AttachmentMetadata;
    const uploader = userById.get(metadata.uploaderId) ?? null;
    return {
      id: file._id.toHexString(),
      name: file.filename,
      size: file.length,
      contentType: metadata.contentType,
      uploadedAt: file.uploadDate,
      uploader,
    };
  });
}
