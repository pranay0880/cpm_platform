import type { ReactNode } from 'react';

interface PanelProps {
  id: string;
  title: string;
  children: ReactNode;
  /** Extra classes for the card, e.g. to fill the height of its grid row. */
  className?: string;
  /** Extra classes for the area under the title. */
  bodyClassName?: string;
}

/** Dashboard gadget: rounded white card with a title row. */
export function Panel({ id, title, children, className = '', bodyClassName = '' }: PanelProps) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className={`card overflow-hidden ${className}`}>
      <h2 id={headingId} className="flex items-center gap-2 px-5 pt-4 pb-2 text-base font-bold text-zinc-900">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-600" />
        {title}
      </h2>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
