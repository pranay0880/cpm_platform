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
      // Current page: a dark bar on the sidebar's left edge (rounded on its inner side), a light tint on the row,
      // and dark text and icon. The bar sits in the scroller's 12px padding, flush with the edge.
      className={`relative flex items-center gap-3 rounded-xl px-3 py-2 ${RAIL_ROW} text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
        isCurrent
          ? 'font-semibold text-brand-900 before:absolute before:inset-y-1 before:-left-3 before:w-1 before:rounded-r-full before:bg-brand-800 bg-brand-50 hover:bg-brand-100'
          : 'font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900'
      }`}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={`flex h-4 w-4 shrink-0 items-center justify-center ${isCurrent ? 'text-brand-800' : 'text-zinc-500'}`}
        >
          {icon}
        </span>
      )}
      <span className={`min-w-0 flex-1 truncate ${COLLAPSIBLE_TEXT}`}>{children}</span>
      {trailing && <span className={`shrink-0 text-xs font-normal text-zinc-500 ${COLLAPSIBLE_TEXT}`}>{trailing}</span>}
    </Link>
  );
}
