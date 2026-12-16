'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/people/avatar';

export interface UserTagPerson {
  id: string;
  name: string;
  email?: string;
  /** Role label, e.g. "Scrum Master". */
  roleLabel?: string;
  avatar?: string | null;
}

/**
 * A person's name as a link-style button inside a sentence (history, comments, attachments).
 * Clicking it opens a small profile card; Escape or a click outside closes it.
 */
export function UserTag({ person }: { person: UserTagPerson | null }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const cardId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onMouseDown = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!person) {
    return <span className="font-medium text-zinc-700">Former user</span>;
  }

  return (
    <span ref={wrapper} className="relative inline-block align-middle">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={cardId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded font-medium text-brand-800 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        <Avatar userId={person.id} name={person.name} avatar={person.avatar} size="xs" />
        {person.name}
      </button>

      {open && (
        <span
          id={cardId}
          role="dialog"
          aria-label={`${person.name} profile`}
          className="absolute left-0 top-full z-30 mt-1 block w-72 rounded-2xl border border-zinc-200/80 bg-white  shadow-pop"
        >
          <span className="flex items-start gap-3 p-4">
            <Avatar userId={person.id} name={person.name} avatar={person.avatar} size="lg" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-brand-800">{person.name}</span>
              {person.roleLabel && <span className="block text-sm text-zinc-700">{person.roleLabel}</span>}
              {person.email && (
                <a href={`mailto:${person.email}`} className="block truncate text-sm text-zinc-700 underline">
                  {person.email}
                </a>
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                button.current?.focus();
              }}
              aria-label="Close"
              className="rounded p-0.5 text-zinc-600 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </span>
          <span className="block border-t border-zinc-200">
            <Link
              href={`/people/${person.id}`}
              className="block px-4 py-2 text-center text-sm font-medium text-brand-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              View profile
            </Link>
          </span>
        </span>
      )}
    </span>
  );
}
