'use client';

import { useActionState, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ActionState } from '@/app/(app)/tasks/[code]/actions';
import { searchMentionPeople, type MentionCandidate } from '@/app/(app)/search/actions';
import { Avatar } from '@/components/people/avatar';
import { encodeMentions, mentionLabel, type Mention } from '@/lib/mentions';

/** Someone suggested as soon as "@" is typed, with why ("You", "Reporter", "Assignee"). */
export interface SuggestedPerson extends MentionCandidate {
  hint: string;
}

type Option = MentionCandidate & { hint?: string };

const MAX_OPTIONS = 5;
const SEARCH_DELAY_MS = 150;
/** "@" at the start or after a space, then the word typed so far, right before the caret. */
const MENTION_QUERY = /(?:^|\s)@([^\s@]{0,40})$/;

function matches(person: MentionCandidate, text: string): boolean {
  const needle = text.toLowerCase();
  return person.name.toLowerCase().includes(needle) || person.id.toLowerCase().includes(needle);
}

export function CommentForm({
  action,
  suggested,
}: {
  action: (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;
  /** Offered first: you, the reporter and the assignee (no duplicates). */
  suggested: SuggestedPerson[];
}) {
  const mentions = useRef<Mention[]>([]);
  const [state, formAction, pending] = useActionState(async (prev: ActionState | undefined, formData: FormData) => {
    const body = typeof formData.get('body') === 'string' ? (formData.get('body') as string) : '';
    formData.set('body', encodeMentions(body, mentions.current));
    const result = await action(prev, formData);
    if (!result.error) {
      mentions.current = [];
    }
    return result;
  }, undefined);

  const textarea = useRef<HTMLTextAreaElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeq = useRef(0);
  /** The "@word" being typed: where the "@" is and the word after it. Null when not mentioning. */
  const [query, setQuery] = useState<{ start: number; text: string } | null>(null);
  const [found, setFound] = useState<MentionCandidate[]>([]);
  const [active, setActive] = useState(0);

  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;

  const options: Option[] = query
    ? query.text === ''
      ? suggested
      : [
          ...suggested.filter((person) => matches(person, query.text)),
          ...found.filter((person) => !suggested.some((s) => s.id === person.id)),
        ].slice(0, MAX_OPTIONS)
    : [];
  const open = query !== null && options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);

  function close() {
    setQuery(null);
    setFound([]);
    setActive(0);
  }

  /** Looks at the text before the caret and opens, updates or closes the list. */
  function update() {
    const box = textarea.current;
    if (!box) {
      return;
    }
    const before = box.value.slice(0, box.selectionStart);
    const match = MENTION_QUERY.exec(before);
    if (!match) {
      close();
      return;
    }
    const text = match[1];
    setQuery({ start: before.length - text.length - 1, text });
    setActive(0);

    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
    }
    const seq = ++searchSeq.current;
    if (text === '') {
      setFound([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      try {
        const people = await searchMentionPeople(text);
        // Ignore answers to older keystrokes.
        if (seq === searchSeq.current) {
          setFound(people);
        }
      } catch {
        // Suggestions are a convenience: the comment can still be written by hand.
      }
    }, SEARCH_DELAY_MS);
  }

  function pick(person: Option) {
    const box = textarea.current;
    if (!box || !query) {
      return;
    }
    const label = `${mentionLabel(person.name)} `;
    const end = query.start + 1 + query.text.length;
    box.value = box.value.slice(0, query.start) + label + box.value.slice(end);
    const caret = query.start + label.length;
    box.focus();
    box.setSelectionRange(caret, caret);
    mentions.current = [...mentions.current, { id: person.id, name: person.name }];
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((activeIndex + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((activeIndex - 1 + options.length) % options.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      pick(options[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  return (
    <form action={formAction} className="space-y-2">
      <label htmlFor="comment-body" className="sr-only">
        Add a comment. Type @ to mention someone.
      </label>
      <div className="relative">
        <textarea
          ref={textarea}
          id="comment-body"
          name="body"
          rows={3}
          required
          placeholder="Add a comment… Type @ to mention someone"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? optionId(activeIndex) : undefined}
          aria-describedby={state?.error ? 'comment-error' : undefined}
          onChange={update}
          onClick={update}
          onKeyDown={onKeyDown}
          onKeyUp={(event) => {
            if (
              event.key === 'ArrowLeft' ||
              event.key === 'ArrowRight' ||
              event.key === 'Home' ||
              event.key === 'End'
            ) {
              update();
            }
          }}
          onBlur={close}
          className="block w-full rounded border border-zinc-400 px-3 py-2 text-sm text-zinc-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700"
        />
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          hidden={!open}
          className="absolute left-0 top-full z-20 mt-1 w-72 max-w-full overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-pop"
        >
          {options.map((person, index) => (
            <li
              key={person.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              // mousedown, not click: picking must happen before the textarea's blur closes the list.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(person);
              }}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
                index === activeIndex ? 'bg-brand-50' : ''
              }`}
            >
              <Avatar userId={person.id} name={person.name} avatar={person.avatar} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-zinc-900">{person.name}</span>
                {person.jobTitle && <span className="block truncate text-xs text-zinc-600">{person.jobTitle}</span>}
              </span>
              {person.hint && <span className="shrink-0 text-xs text-zinc-600">{person.hint}</span>}
            </li>
          ))}
        </ul>
      </div>
      <p aria-live="polite" className="sr-only">
        {open ? `${options.length} ${options.length === 1 ? 'person' : 'people'} found. Use arrow keys and Enter.` : ''}
      </p>
      {state?.error && (
        <p id="comment-error" role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {pending ? 'Saving…' : 'Save comment'}
      </button>
    </form>
  );
}
