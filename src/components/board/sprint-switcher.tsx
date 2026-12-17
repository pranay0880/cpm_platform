import { DropdownDetails } from '@/components/ui/dropdown-details';
import Link from 'next/link';

const STATE_LABEL = { active: 'Active', planned: 'Planned', closed: 'Closed' } as const;

/** "Switch sprint" dropdown on the board: lists the project's open sprints (closes on an outside click or Escape). */
export function SprintSwitcher({
  currentId,
  options,
}: {
  currentId: string | null;
  options: { id: string; name: string; state: keyof typeof STATE_LABEL; href: string }[];
}) {
  return (
    <DropdownDetails className="group relative">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-800 shadow-tile hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 [&::-webkit-details-marker]:hidden">
        Switch sprint
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="group-open:rotate-180">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </summary>
      <ul className="absolute left-0 z-20 mt-1 min-w-64 rounded-2xl border border-zinc-200/80 bg-white py-1 shadow-pop">
        {options.map((option) => (
          <li key={option.id}>
            <Link
              href={option.href}
              aria-current={option.id === currentId ? 'page' : undefined}
              className={`mx-1 flex items-center justify-between gap-4 rounded-lg px-3 py-2 text-sm hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none ${
                option.id === currentId ? 'font-semibold text-brand-800' : 'text-zinc-900'
              }`}
            >
              {option.name}
              <span className="text-xs font-normal text-zinc-600">{STATE_LABEL[option.state]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </DropdownDetails>
  );
}
