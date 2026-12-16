import { DropdownDetails } from '@/components/ui/dropdown-details';
import { TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { CREATABLE_TYPES } from '@/lib/tasks/creatable';

/**
 * "Create ▾" button opening Story / Bug / Spike / Epic links. Native <details>, so it works
 * without JavaScript and with the keyboard. `query` is appended to each link (e.g. project, release).
 */
export function CreateMenu({ query }: { query: Record<string, string> }) {
  const extra = new URLSearchParams(query).toString();
  return (
    <DropdownDetails className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
        Create
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </summary>
      <ul className="absolute right-0 z-10 mt-1 w-40 rounded-2xl border border-zinc-200/80 bg-white py-1 shadow-pop">
        {CREATABLE_TYPES.map((type) => (
          <li key={type}>
            <a
              href={`/create/work-item?type=${type}${extra ? `&${extra}` : ''}`}
              className="block px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none"
            >
              {TASK_TYPE_LABELS[type]}
            </a>
          </li>
        ))}
      </ul>
    </DropdownDetails>
  );
}
