'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

export interface NavMenuItem {
  href: string;
  label: string;
  /** Secondary text shown after the label. */
  hint?: string;
}

interface NavMenuProps {
  label: string;
  items: NavMenuItem[];
  /** Link shown under a divider at the end, e.g. "All projects". */
  footer?: NavMenuItem;
  /** Highlights the button when the current path matches this regular expression. */
  activePattern: string;
  emptyText: string;
}

/** Header dropdown: a button that opens a list of links. Closes on Escape, outside click or navigation. */
export function NavMenu({ label, items, footer, activePattern, emptyText }: NavMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const isCurrent = new RegExp(activePattern).test(pathname);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onMouseDown = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const itemClass = 'block px-3 py-2 text-sm text-zinc-900 hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none';

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex items-center gap-1 rounded px-3 py-2 text-sm font-medium text-white hover:bg-brand-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
          isCurrent ? 'bg-brand-900' : ''
        }`}
      >
        {label}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute left-0 z-20 mt-1 min-w-64 rounded border border-zinc-200 bg-white py-1 shadow-lg"
        >
          {items.length === 0 ? (
            <p className="px-3 py-2 text-sm text-zinc-600">{emptyText}</p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={itemClass} onClick={() => setOpen(false)}>
                    {item.label}
                    {item.hint && <span className="ml-2 text-zinc-600">{item.hint}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {footer && (
            <div className="mt-1 border-t border-zinc-200 pt-1">
              <Link href={footer.href} className={`${itemClass} text-brand-800`} onClick={() => setOpen(false)}>
                {footer.label}
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
