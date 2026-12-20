'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface NavMenuItem {
  href: string;
  label: string;
  /** Secondary text shown after the label. */
  hint?: string;
  /** Small decorative symbol before the label, e.g. the work-item type icon. */
  icon?: ReactNode;
}

interface NavMenuProps {
  label: string;
  items: NavMenuItem[];
  /** Link shown under a divider at the end, e.g. "All projects". */
  footer?: NavMenuItem;
  /** Highlights the button when the current path matches this regular expression. */
  activePattern: string;
  emptyText: string;
  /** "primary": filled violet pill (top-bar Create). Default: plain text button. */
  variant?: 'primary' | 'plain';
  /** Which edge the dropdown lines up with. */
  align?: 'left' | 'right';
}

/** Header dropdown: a button that opens a list of links. Closes on Escape, outside click or navigation. */
export function NavMenu({
  label,
  items,
  footer,
  activePattern,
  emptyText,
  variant = 'plain',
  align = 'left',
}: NavMenuProps) {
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

  const itemClass =
    'block rounded-lg px-3 py-2 text-sm text-zinc-900 hover:bg-brand-50 focus:bg-brand-50 focus:outline-none';
  const buttonClass =
    variant === 'primary'
      ? 'inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgb(91_76_224/0.6)] hover:bg-brand-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200'
      : `inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
          isCurrent ? 'bg-brand-100 text-brand-900' : ''
        }`;

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={buttonClass}
      >
        {label}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} z-30 mt-2 min-w-64 rounded-2xl border border-zinc-200/80 bg-white p-1.5 shadow-pop`}
        >
          {items.length === 0 ? (
            <p className="px-3 py-2 text-sm text-zinc-600">{emptyText}</p>
          ) : (
            <ul>
              {items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`${itemClass} ${item.icon ? 'flex items-center gap-2.5' : ''}`}
                    onClick={() => setOpen(false)}
                  >
                    {item.icon && (
                      <span aria-hidden="true" className="flex shrink-0">
                        {item.icon}
                      </span>
                    )}
                    {item.label}
                    {item.hint && <span className="ml-2 text-zinc-600">{item.hint}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {footer && (
            <div className="mt-1 border-t border-zinc-100 pt-1">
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
