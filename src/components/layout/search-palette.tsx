'use client';

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { searchEverything, type SearchResults } from '@/app/(app)/search/actions';
import { TaskTypeIcon } from '@/components/tasks/task-icons';

const DEBOUNCE_MS = 180;

interface Item {
  key: string;
  group: 'Tickets' | 'Projects' | 'People';
  href: string;
  label: string;
  detail: string;
  icon: ReactNode;
}

function toItems(results: SearchResults): Item[] {
  return [
    ...results.tasks.map((task) => ({
      key: `t-${task.taskCode}`,
      group: 'Tickets' as const,
      href: `/tasks/${task.taskCode}`,
      label: task.title,
      detail: task.done ? `${task.taskCode} · Done` : task.taskCode,
      icon: <TaskTypeIcon type={task.type} decorative />,
    })),
    ...results.projects.map((project) => ({
      key: `p-${project.projectCode}`,
      group: 'Projects' as const,
      href: `/projects/${project.projectCode}`,
      label: project.name,
      detail: project.projectCode,
      icon: <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-brand-600" />,
    })),
    ...results.people.map((person) => ({
      key: `u-${person.id}`,
      group: 'People' as const,
      href: `/people/${person.id}`,
      label: person.name,
      detail: [person.jobTitle, person.email].filter(Boolean).join(' · '),
      icon: <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-zinc-400" />,
    })),
  ];
}

/** True when a keystroke is meant for a text field, so "/" should type rather than open search. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/** Header search: a button, Ctrl+K / ⌘K or "/" opens a dialog that finds tickets, projects and people. */
export function SearchPalette() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(0);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [searched, setSearched] = useState('');
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  const listId = useId();
  const titleId = useId();

  const open = () => {
    dialog.current?.showModal();
    input.current?.select();
  };
  const close = () => dialog.current?.close();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      if (shortcut || (event.key === '/' && !isTyping(event.target))) {
        event.preventDefault();
        if (dialog.current?.open) {
          input.current?.select();
        } else {
          dialog.current?.showModal();
          input.current?.select();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const runSearch = (text: string) => {
    const request = ++latest.current;
    startTransition(async () => {
      const results = await searchEverything(text);
      // A slower, older request must not overwrite newer results.
      if (request === latest.current) {
        setItems(toItems(results));
        setSearched(text);
        setActive(0);
      }
    });
  };

  // Debounce typing; an empty box clears the list.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      latest.current += 1;
      return;
    }
    const timer = window.setTimeout(() => runSearch(text), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // runSearch only uses refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const visible = query.trim() ? items : [];
  const go = (item: Item | undefined) => {
    if (!item) {
      return;
    }
    dialog.current?.close();
    setQuery('');
    router.push(item.href);
  };

  const optionId = (index: number) => `${listId}-${index}`;
  const groups = (['Tickets', 'Projects', 'People'] as const)
    .map((group) => ({
      group,
      entries: visible.map((item, index) => ({ item, index })).filter((entry) => entry.item.group === group),
    }))
    .filter((group) => group.entries.length > 0);

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-keyshortcuts="Control+K Meta+K /"
        className="mr-auto flex h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white/80 px-3 text-sm text-zinc-500 shadow-card hover:border-zinc-300 hover:text-zinc-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 sm:w-64"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <span className="truncate whitespace-nowrap max-sm:sr-only">Search…</span>
        <kbd className="ml-auto hidden shrink-0 rounded-md border border-zinc-200 px-1.5 font-sans text-[11px] whitespace-nowrap text-zinc-500 sm:inline">
          Ctrl K
        </kbd>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // A click on the dimmed area lands on the <dialog> itself (its box is the panel; the rest is backdrop).
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const box = event.currentTarget.getBoundingClientRect();
            const inside =
              event.clientX >= box.left &&
              event.clientX <= box.right &&
              event.clientY >= box.top &&
              event.clientY <= box.bottom;
            if (!inside) {
              close();
            }
          }
        }}
        className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl overscroll-contain rounded-2xl p-0 shadow-pop backdrop:bg-zinc-900/40 backdrop:backdrop-blur-[1px]"
      >
        <h2 id={titleId} className="sr-only">
          Search
        </h2>
        <div className="flex items-center gap-2 border-b border-zinc-200 px-4">
          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-zinc-500">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            type="search"
            role="combobox"
            aria-label="Search tickets, projects and people"
            aria-expanded={visible.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={visible.length > 0 ? optionId(active) : undefined}
            placeholder="Search by key (P1-0004), title, project or person"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((index) => (visible.length ? (index + 1) % visible.length : 0));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((index) => (visible.length ? (index - 1 + visible.length) % visible.length : 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                go(visible[active]);
              }
            }}
            className="h-14 w-full bg-transparent text-base text-zinc-900 placeholder:text-zinc-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="button"
            onClick={close}
            title="Close (Esc)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span className="sr-only">Close search</span>
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto overscroll-contain p-2">
          <div role="listbox" id={listId} aria-label="Results">
            {groups.map(({ group, entries }) => (
              <div key={group} role="group" aria-labelledby={`${listId}-${group}`} className="mb-1">
                <div
                  id={`${listId}-${group}`}
                  className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.1em] text-zinc-500 uppercase"
                >
                  {group}
                </div>
                {entries.map(({ item, index }) => (
                  <div
                    key={item.key}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    onMouseMove={() => setActive(index)}
                    onClick={() => go(item)}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${
                      index === active ? 'bg-brand-50 text-brand-900' : 'text-zinc-800'
                    }`}
                  >
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">{item.icon}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
                    <span className="shrink-0 truncate text-xs text-zinc-500">{item.detail}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p role="status" aria-live="polite" className="px-3 py-2 text-sm text-zinc-600">
            {!query.trim()
              ? 'Type a ticket key, a title, a project or a person. ↑ ↓ to choose, Enter to open.'
              : pending && searched !== query.trim()
                ? 'Searching…'
                : visible.length === 0
                  ? `No results for “${query.trim()}”.`
                  : `${visible.length} ${visible.length === 1 ? 'result' : 'results'}`}
          </p>
        </div>
      </dialog>
    </>
  );
}
