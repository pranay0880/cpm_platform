import { PERSON_ID_PATTERN } from '@/lib/people/person-id';
import { Readable } from 'node:stream';
import { GridFSBucket } from 'mongodb';
import { getSessionUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db/mongo';

/** A person's uploaded photo, for signed-in users only. The ?v= version in the URL busts the cache on change. */
export async function GET(_request: Request, { params }: RouteContext<'/avatars/[userId]'>) {
  if (!(await getSessionUser())) {
    return new Response('Sign in to view this image.', { status: 401 });
  }
  const { userId } = await params;
  if (!PERSON_ID_PATTERN.test(userId)) {
    return new Response('Not found', { status: 404 });
  }
  const bucket = new GridFSBucket(await getDb(), { bucketName: 'avatars' });
  const file = await bucket
    .find({ 'metadata.userId': userId })
    .sort({ uploadDate: -1 })
    .next();
  if (!file) {
    return new Response('Not found', { status: 404 });
  }
  const stream = Readable.toWeb(bucket.openDownloadStream(file._id)) as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      'Content-Type': String((file.metadata as { contentType: string }).contentType),
      'Content-Length': String(file.length),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, max-age=86400',
    },
  });
}
