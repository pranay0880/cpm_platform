'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** Header link that marks itself as the current page. */
export function NavLink({
  href,
  activePattern,
  children,
}: {
  href: string;
  /** Regular expression for the paths that mark this link current; defaults to paths under href. */
  activePattern?: string;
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
      className={`rounded px-3 py-2 text-sm font-medium text-white hover:bg-brand-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
        isCurrent ? 'bg-brand-900' : ''
      }`}
    >
      {children}
    </Link>
  );
}
