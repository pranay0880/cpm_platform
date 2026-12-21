'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/people/avatar';

/** Avatar button at the right of the header: opens a menu with the person's details, profile link and Sign out. */
export function ProfileMenu({
  user,
}: {
  user: { id: string; name: string; email: string; roleLabel: string; avatar: string | null };
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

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

  const itemClass =
    'flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-zinc-900 hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none';

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Your profile and settings: ${user.name}`}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-semibold text-brand-800 ring-2 ring-white shadow-card hover:ring-brand-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
      >
        <Avatar userId={user.id} name={user.name} avatar={user.avatar} size="md" />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-zinc-200/80 bg-white py-1 shadow-pop"
        >
          <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3">
            <Avatar userId={user.id} name={user.name} avatar={user.avatar} size="lg" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-zinc-900">{user.name}</span>
              <span className="block truncate text-xs text-zinc-700">{user.roleLabel}</span>
              <span className="block truncate text-xs text-zinc-600">{user.email}</span>
            </span>
          </div>
          <ul>
            <li>
              <Link href={`/people/${user.id}`} className={itemClass} onClick={() => setOpen(false)}>
                Your profile
              </Link>
            </li>
            <li className="border-t border-zinc-200">
              {/* A full page POST: the sign-out response clears this site's cookies, storage and cache. */}
              <form action="/logout" method="post">
                <button type="submit" className={itemClass}>
                  Sign out
                </button>
              </form>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
