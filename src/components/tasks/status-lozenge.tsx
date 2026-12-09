import type { StatusCategory } from '@/lib/tasks/constants';

const CATEGORY_CLASSES: Record<StatusCategory, string> = {
  todo: 'bg-zinc-200 text-zinc-800',
  in_progress: 'bg-blue-100 text-blue-900',
  done: 'bg-green-100 text-green-900',
};

export function StatusLozenge({ name, category }: { name: string; category: StatusCategory }) {
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide ${CATEGORY_CLASSES[category]}`}
    >
      {name}
    </span>
  );
}
