'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/people/avatar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ACCESS_LEVEL_LABELS, ACCESS_LEVELS, type AccessLevel } from '@/lib/auth/roles';
import { changeAccess } from '@/app/(app)/access/actions';

export interface AccessTablePerson {
  id: string;
  name: string;
  email: string;
  jobTitle: string | null;
  team: string | null;
  avatar: string | null;
  level: AccessLevel | null;
  source: 'cadence' | 'authx' | null;
  /** e.g. "Changed by Pranay Dasari · 21 Dec 2026", already formatted. */
  changedLine: string | null;
}

const LEVEL_CHIPS: Record<AccessLevel, string> = {
  admin: 'bg-brand-700 text-white ring-brand-700',
  manager: 'bg-brand-50 text-brand-800 ring-brand-200',
  scrum_master: 'bg-violet-50 text-violet-800 ring-violet-200',
  team_lead: 'bg-teal-50 text-teal-800 ring-teal-200',
  employee: 'bg-zinc-100 text-zinc-700 ring-zinc-200',
};

const LEVEL_HINTS: Record<AccessLevel, string> = {
  admin: 'Everything a Manager can do, plus managing access',
  manager: 'Runs every project, approves work, edits credit rules',
  scrum_master: 'Runs the projects they’re Scrum Master of',
  team_lead: 'Works on tickets and helps the team',
  employee: 'Works on the tickets assigned to them',
};

type Tab = 'with' | 'without';
type Pending = { person: AccessTablePerson; level: AccessLevel | null } | null;

/** Everyone in the AuthX list, with their Cadence access. Admins change it; others only see it. */
export function AccessTable({
  people,
  canEdit,
  canManageAdmins,
  currentUserId,
}: {
  people: AccessTablePerson[];
  canEdit: boolean;
  /** May give, change or remove Admin access (Admins only). */
  canManageAdmins: boolean;
  currentUserId: string;
}) {
  const levels = canManageAdmins ? ACCESS_LEVELS : ACCESS_LEVELS.filter((level) => level !== 'admin');
  const [tab, setTab] = useState<Tab>('with');
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<AccessLevel | 'all'>('all');
  const [confirm, setConfirm] = useState<Pending>(null);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const withAccess = people.filter((person) => person.level !== null);
  const withoutAccess = people.filter((person) => person.level === null);
  const counts = useMemo(() => {
    const map = new Map<AccessLevel, number>();
    for (const person of withAccess) {
      map.set(person.level!, (map.get(person.level!) ?? 0) + 1);
    }
    return map;
  }, [withAccess]);

  const text = query.trim().toLowerCase();
  const shown = (tab === 'with' ? withAccess : withoutAccess).filter(
    (person) =>
      (tab === 'without' || levelFilter === 'all' || person.level === levelFilter) &&
      (!text ||
        person.name.toLowerCase().includes(text) ||
        person.email.includes(text) ||
        person.id.toLowerCase().includes(text) ||
        (person.jobTitle ?? '').toLowerCase().includes(text)),
  );

  const save = (person: AccessTablePerson, level: AccessLevel | null) => {
    setBusyId(person.id);
    setStatus(null);
    startTransition(async () => {
      const result = await changeAccess(person.id, level ?? '');
      setBusyId(null);
      setStatus(
        result.error
          ? { tone: 'error', text: `${person.name}: ${result.error}` }
          : {
              tone: 'ok',
              text: level
                ? `${person.name} is now ${ACCESS_LEVEL_LABELS[level]}.`
                : `${person.name} no longer has access to Cadence.`,
            },
      );
    });
  };

  /** Removing access and making someone Admin ask first; other changes save straight away. */
  const request = (person: AccessTablePerson, level: AccessLevel | null) => {
    if (level === person.level) {
      return;
    }
    if (level === null || level === 'admin' || person.id === currentUserId) {
      setConfirm({ person, level });
    } else {
      save(person, level);
    }
  };

  return (
    <div aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="People">
          <ul className="flex rounded-full bg-zinc-100 p-1">
            {(
              [
                ['with', 'Has access', withAccess.length],
                ['without', 'No access', withoutAccess.length],
              ] as const
            ).map(([value, label, count]) => (
              <li key={value}>
                <button
                  type="button"
                  aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    tab === value ? 'bg-white text-brand-900 shadow-tile' : 'text-zinc-700 hover:text-zinc-900'
                  }`}
                >
                  {label}
                  <span
                    className={`rounded-full px-1.5 text-xs tabular-nums ${
                      tab === value ? 'bg-brand-50 text-brand-800' : 'bg-zinc-200/70 text-zinc-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <label className="relative block w-full sm:w-72">
          <span className="sr-only">Search people</span>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 16 16"
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
          >
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, email, EmpId or job title"
            className="w-full rounded-full border border-zinc-200 bg-white py-2 pr-4 pl-9 text-sm text-zinc-900 shadow-tile placeholder:text-zinc-400 focus:border-brand-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          />
        </label>
      </div>

      {tab === 'with' && (
        <ul aria-label="Filter by level" className="mt-3 flex flex-wrap gap-1.5">
          {(['all', ...ACCESS_LEVELS] as const).map((value) => {
            const count = value === 'all' ? withAccess.length : (counts.get(value) ?? 0);
            const active = levelFilter === value;
            return (
              <li key={value}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLevelFilter(value)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    active
                      ? 'bg-brand-700 text-white ring-brand-700'
                      : 'bg-white text-zinc-700 ring-zinc-200 hover:bg-brand-50 hover:ring-brand-200'
                  }`}
                >
                  {value === 'all' ? 'All' : ACCESS_LEVEL_LABELS[value]}
                  <span className="tabular-nums opacity-70">{count}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p
        role="status"
        aria-live="polite"
        className={`mt-3 min-h-5 text-sm font-medium ${status?.tone === 'error' ? 'text-red-700' : 'text-green-800'}`}
      >
        {status?.text}
      </p>

      {shown.length === 0 ? (
        <p className="mt-2 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-10 text-center text-sm text-zinc-600">
          {text
            ? 'Nobody matches that search.'
            : tab === 'with'
              ? 'Nobody has this level.'
              : 'Everyone in the AuthX list already has access.'}
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-tile">
          {shown.map((person) => (
            <li
              key={person.id}
              className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${busyId === person.id ? 'opacity-60' : ''}`}
            >
              <Avatar userId={person.id} name={person.name} avatar={person.avatar} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-zinc-900">
                  <Link href={`/people/${person.id}`} className="hover:text-brand-800 hover:underline">
                    {person.name}
                  </Link>
                  {person.id === currentUserId && (
                    <span className="ml-1.5 text-xs font-medium text-brand-800">(you)</span>
                  )}
                </p>
                <p className="truncate text-xs text-zinc-600">
                  {[person.jobTitle, person.email, person.id].filter(Boolean).join(' · ')}
                </p>
                {person.changedLine && <p className="truncate text-[11px] text-zinc-500">{person.changedLine}</p>}
                {person.source === 'authx' && <p className="text-[11px] text-zinc-500">From their AuthX access code</p>}
              </div>

              {canEdit && (canManageAdmins || person.level !== 'admin') ? (
                person.level === null ? (
                  <GrantButtons
                    person={person}
                    levels={levels}
                    disabled={pending}
                    onPick={(level) => request(person, level)}
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <label className="relative inline-flex items-center">
                      <span className="sr-only">Access level for {person.name}</span>
                      <select
                        value={person.level}
                        disabled={pending}
                        onChange={(event) => request(person, event.target.value as AccessLevel)}
                        className={`appearance-none rounded-full py-1.5 pr-8 pl-3 text-xs font-semibold ring-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:opacity-60 ${LEVEL_CHIPS[person.level]}`}
                      >
                        {levels.map((level) => (
                          <option key={level} value={level} className="bg-white text-zinc-900">
                            {ACCESS_LEVEL_LABELS[level]}
                          </option>
                        ))}
                      </select>
                      <svg
                        aria-hidden="true"
                        width="10"
                        height="10"
                        viewBox="0 0 12 12"
                        className="pointer-events-none absolute right-3 opacity-70"
                      >
                        <path
                          d="M3 4.5 6 7.5l3-3"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                    </label>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => request(person, null)}
                      title="Remove access"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 hover:bg-red-50 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-50"
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                        <path
                          d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.7 6.5v4.5M9.3 6.5v4.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="sr-only">Remove access for {person.name}</span>
                    </button>
                  </div>
                )
              ) : person.level ? (
                <span
                  title={
                    canEdit && person.level === 'admin'
                      ? 'Only an Admin can change Admin access'
                      : LEVEL_HINTS[person.level]
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${LEVEL_CHIPS[person.level]}`}
                >
                  {ACCESS_LEVEL_LABELS[person.level]}
                </span>
              ) : (
                <span className="text-xs text-zinc-500">No access</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirm !== null}
        tone={confirm?.level === null ? 'danger' : 'primary'}
        title={
          confirm === null
            ? ''
            : confirm.level === null
              ? `Remove ${confirm.person.name}’s access?`
              : confirm.person.id === currentUserId
                ? `Change your own access to ${ACCESS_LEVEL_LABELS[confirm.level]}?`
                : `Make ${confirm.person.name} an Admin?`
        }
        message={
          confirm === null
            ? ''
            : confirm.level === null
              ? 'They’re signed out on their next click and can’t sign in to Cadence. Their tickets, comments and history stay. You can give access again at any time.'
              : confirm.person.id === currentUserId
                ? confirm.level === 'admin'
                  ? 'You keep full access.'
                  : 'You’ll lose the Access page straight away, and only another Admin can give it back.'
                : 'Admins can give, change and remove anyone’s access, including other Admins.'
        }
        confirmLabel={confirm?.level === null ? 'Remove access' : 'Confirm'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const next = confirm;
          setConfirm(null);
          if (next) {
            save(next.person, next.level);
          }
        }}
      />
    </div>
  );
}

/** For someone without access: pick the level to give them. */
function GrantButtons({
  person,
  levels,
  disabled,
  onPick,
}: {
  person: AccessTablePerson;
  levels: readonly AccessLevel[];
  disabled: boolean;
  onPick: (level: AccessLevel) => void;
}) {
  const [level, setLevel] = useState<AccessLevel>('employee');
  return (
    <div className="flex items-center gap-2">
      <label className="relative inline-flex items-center">
        <span className="sr-only">Level to give {person.name}</span>
        <select
          value={level}
          disabled={disabled}
          onChange={(event) => setLevel(event.target.value as AccessLevel)}
          className="appearance-none rounded-full bg-white py-1.5 pr-8 pl-3 text-xs font-medium text-zinc-800 ring-1 ring-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          {levels.map((value) => (
            <option key={value} value={value}>
              {ACCESS_LEVEL_LABELS[value]}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          width="10"
          height="10"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute right-3 text-zinc-500"
        >
          <path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </label>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onPick(level)}
        className="rounded-full bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-50"
      >
        Give access<span className="sr-only"> to {person.name}</span>
      </button>
    </div>
  );
}
