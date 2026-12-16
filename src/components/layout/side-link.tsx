'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { COLLAPSIBLE_TEXT, RAIL_ROW } from './sidebar-classes';

/** Sidebar link that marks itself as the current page with a soft violet pill. */
export function SideLink({
  href,
  activePattern,
  icon,
  trailing,
  children,
}: {
  href: string;
  /** Regular expression for the paths that mark this link current; defaults to paths under href. */
  activePattern?: string;
  icon?: ReactNode;
  /** Small text on the right, e.g. a count or code. */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isCurrent = activePattern
    ? new RegExp(activePattern).test(pathname)
    : href === '/'
      ? pathname === '/'
      : pathname.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={isCurrent ? 'page' : undefined}
      title={typeof children === 'string' ? children : undefined}
      className={`flex items-center gap-3 rounded-xl px-3 py-2 ${RAIL_ROW} text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
        isCurrent ? 'bg-brand-100 text-brand-900' : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900'
      }`}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={`flex h-4 w-4 shrink-0 items-center justify-center ${isCurrent ? '' : 'text-zinc-500'}`}
        >
          {icon}
        </span>
      )}
      <span className={`min-w-0 flex-1 truncate ${COLLAPSIBLE_TEXT}`}>{children}</span>
      {trailing && <span className={`shrink-0 text-xs font-normal text-zinc-500 ${COLLAPSIBLE_TEXT}`}>{trailing}</span>}
    </Link>
  );
}
