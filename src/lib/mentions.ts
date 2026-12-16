import { PERSON_ID_PATTERN } from '@/lib/people/person-id';

/**
 * @mentions in comment text. The box shows "@Pranay Dasari"; the stored comment holds
 * "@[Pranay Dasari](AA123)" so it can link to the person even if two people share a name.
 * Plain module (client and server).
 */
export interface Mention {
  id: string;
  name: string;
}

const TOKEN = /@\[([^\]\n]{1,100})\]\(([\w-]{1,40})\)/g;

/** Brackets would break the stored token, so they are dropped from names. */
function safeName(name: string): string {
  return name.replace(/[[\]]/g, '').trim();
}

/** The text shown in the comment box for a mention. */
export function mentionLabel(name: string): string {
  return `@${safeName(name)}`;
}

/** Turns "@Name" written in the box into stored tokens, for the people picked from the list. */
export function encodeMentions(body: string, mentions: readonly Mention[]): string {
  // Longest names first, so "@Raj Kumar" isn't half-replaced by a mention of "@Raj".
  const sorted = [...new Map(mentions.map((m) => [m.id, m])).values()].sort((a, b) => b.name.length - a.name.length);
  let result = body;
  for (const mention of sorted) {
    const label = mentionLabel(mention.name);
    result = result.split(label).join(`@[${safeName(mention.name)}](${mention.id})`);
  }
  return result;
}

export type CommentPart = { kind: 'text'; text: string } | { kind: 'mention'; name: string; id: string };

/** Splits a stored comment into text and mentions, for display. */
export function splitMentions(body: string): CommentPart[] {
  const parts: CommentPart[] = [];
  let last = 0;
  for (const match of body.matchAll(TOKEN)) {
    const [whole, name, id] = match;
    if (!PERSON_ID_PATTERN.test(id)) {
      continue;
    }
    if (match.index > last) {
      parts.push({ kind: 'text', text: body.slice(last, match.index) });
    }
    parts.push({ kind: 'mention', name, id });
    last = match.index + whole.length;
  }
  if (last < body.length) {
    parts.push({ kind: 'text', text: body.slice(last) });
  }
  return parts;
}

/** The people mentioned in a stored comment. */
export function mentionedIds(body: string): string[] {
  return [...new Set(splitMentions(body).flatMap((part) => (part.kind === 'mention' ? [part.id] : [])))];
}

/** A stored comment as plain text ("@Name" for mentions), cut to `max` characters for previews. */
export function commentExcerpt(body: string, max: number): string {
  const text = splitMentions(body)
    .map((part) => (part.kind === 'text' ? part.text : `@${part.name}`))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
