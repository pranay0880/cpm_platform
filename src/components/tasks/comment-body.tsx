import Link from 'next/link';
import { splitMentions } from '@/lib/mentions';

/** A saved comment, with @mentions shown as links to the person's profile. */
export function CommentBody({ body }: { body: string }) {
  return (
    <p className="mt-1 whitespace-pre-wrap text-zinc-900">
      {splitMentions(body).map((part, index) =>
        part.kind === 'text' ? (
          part.text
        ) : (
          <Link
            key={index}
            href={`/people/${part.id}`}
            className="rounded bg-brand-50 px-0.5 font-medium text-brand-800 hover:underline"
          >
            @{part.name}
          </Link>
        ),
      )}
    </p>
  );
}
