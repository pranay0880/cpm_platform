import type { ReactNode } from 'react';

interface PanelProps {
  id: string;
  title: string;
  children: ReactNode;
}

/** Dashboard gadget: coloured title bar over a white body. */
export function Panel({ id, title, children }: PanelProps) {
  const headingId = `${id}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-md border border-zinc-200 bg-white shadow-sm"
    >
      <h2 id={headingId} className="bg-brand-800 px-3 py-2 text-sm font-semibold text-white">
        {title}
      </h2>
      <div>{children}</div>
    </section>
  );
}
