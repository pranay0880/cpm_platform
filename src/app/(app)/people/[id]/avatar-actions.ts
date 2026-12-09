'use server';

import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { refresh } from 'next/cache';
import { GridFSBucket } from 'mongodb';
import { requireUser } from '@/lib/auth/dal';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { UserSettingsDoc } from '@/lib/db/types';
import { AVATAR_UPLOAD_TYPES, MAX_AVATAR_BYTES, PRESET_BY_ID } from '@/lib/avatars/presets';
import { extensionOf } from '@/lib/attachments/rules';

export interface AvatarState {
  error?: string;
  saved?: boolean;
}

const GENERIC_ERROR = 'Something went wrong. Please try again.';
/** GridFS bucket for uploaded photos: avatars.files / avatars.chunks, one file per user (metadata.userId). */
const AVATAR_BUCKET = 'avatars';

async function removeUploadedPhotos(userId: string) {
  const bucket = new GridFSBucket(await getDb(), { bucketName: AVATAR_BUCKET });
  const old = await bucket.find({ 'metadata.userId': userId }, { projection: { _id: 1 } }).toArray();
  await Promise.all(old.map((file) => bucket.delete(file._id)));
}

/** Avatars are app-only, so they live in userSettings (keyed by EmpId), not in AuthX. */
async function saveAvatar(userId: string, avatar: string | null) {
  await (
    await getDb()
  )
    .collection<UserSettingsDoc>(COLLECTIONS.userSettings)
    .updateOne({ _id: userId }, { $set: { avatar, updatedAt: new Date() } }, { upsert: true });
}

/** People change only their own avatar. */
export async function choosePresetAvatar(presetId: string, _prev: AvatarState | undefined): Promise<AvatarState> {
  const user = await requireUser();
  if (!PRESET_BY_ID.has(presetId)) {
    return { error: 'Choose one of the avatars shown.' };
  }
  try {
    const id = user.id;
    await saveAvatar(id, `preset:${presetId}`);
    await removeUploadedPhotos(id);
  } catch (cause) {
    console.error('choosePresetAvatar failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { saved: true };
}

export async function uploadAvatar(_prev: AvatarState | undefined, formData: FormData): Promise<AvatarState> {
  const user = await requireUser();
  const file = formData.get('photo');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Choose a photo to upload.' };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return { error: 'Use a photo of up to 1 MB.' };
  }
  const contentType = AVATAR_UPLOAD_TYPES[extensionOf(file.name)];
  if (!contentType) {
    return { error: 'Use a PNG, JPG or WebP image.' };
  }

  try {
    const id = user.id;
    await removeUploadedPhotos(id);
    const bucket = new GridFSBucket(await getDb(), { bucketName: AVATAR_BUCKET });
    const upload = bucket.openUploadStream(`avatar-${user.id}`, { metadata: { userId: id, contentType } });
    await pipeline(Readable.fromWeb(file.stream() as NodeReadableStream), upload);
    // The version changes the image URL, so browsers fetch the new photo instead of a cached one.
    await saveAvatar(id, `upload:${upload.id.toHexString()}`);
  } catch (cause) {
    console.error('uploadAvatar failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { saved: true };
}

/** Back to initials. */
export async function removeAvatar(_prev: AvatarState | undefined): Promise<AvatarState> {
  const user = await requireUser();
  try {
    const id = user.id;
    await saveAvatar(id, null);
    await removeUploadedPhotos(id);
  } catch (cause) {
    console.error('removeAvatar failed', cause);
    return { error: GENERIC_ERROR };
  }
  refresh();
  return { saved: true };
}
