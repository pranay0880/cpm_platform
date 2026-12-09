import { Readable } from 'node:stream';
import { ObjectId } from 'mongodb';
import { getSessionUser } from '@/lib/auth/session';
import { attachmentBucket, type AttachmentMetadata } from '@/lib/services/attachments';
import { INLINE_TYPES } from '@/lib/attachments/rules';

/** Streams one attachment to a signed-in user. Images open in the browser; other files download. */
export async function GET(_request: Request, { params }: RouteContext<'/attachments/[id]'>) {
  const user = await getSessionUser();
  if (!user) {
    return new Response('Sign in to view attachments.', { status: 401 });
  }
  const { id } = await params;
  if (!ObjectId.isValid(id)) {
    return new Response('Not found', { status: 404 });
  }

  const bucket = await attachmentBucket();
  const file = await bucket.find({ _id: new ObjectId(id) }).next();
  if (!file) {
    return new Response('Not found', { status: 404 });
  }
  const { contentType } = file.metadata as AttachmentMetadata;
  const disposition = INLINE_TYPES.has(contentType) ? 'inline' : 'attachment';
  // ASCII fallback plus the RFC 5987 UTF-8 name, so non-English file names survive.
  const asciiName = file.filename.replace(/[^\x20-\x7e]/g, '_');
  const stream = Readable.toWeb(bucket.openDownloadStream(file._id)) as ReadableStream<Uint8Array>;

  return new Response(stream, {
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(file.length),
      'Content-Disposition': `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, no-store',
    },
  });
}
