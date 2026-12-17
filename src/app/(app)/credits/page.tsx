import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canEditCreditRules } from '@/lib/auth/permissions';
import {
  getCreditSettings,
  getLeaderboard,
  getPersonCredits,
  LEADERBOARD_PERIODS,
  listCreditProjects,
  type LeaderboardPeriod,
} from '@/lib/services/credits';
import { CREDIT_RULES, type CreditScope } from '@/lib/credits/rules';
import { Avatar } from '@/components/people/avatar';
import { CreditRulesForm } from '@/components/credits/credit-rules-form';
import { formatDateTime } from '@/lib/format';
import { saveCreditRules } from './actions';

export const metadata: Metadata = { title: 'Credits' };

const PERIOD_LABELS: Record<LeaderboardPeriod, string> = {
  month: 'This month',
  last_month: 'Last month',
  all: 'All time',
};
const LEADERBOARD_SIZE = 50;
/** A little celebration for the podium. */
const MEDALS = ['🥇', '🥈', '🥉'];

type Props = PageProps<'/credits'>;

export default function CreditsPage({ searchParams }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <h1 className="text-2xl font-bold text-zinc-900">Credit points</h1>
      <p className="mt-1 max-w-3xl text-sm text-zinc-600">
        Earned for finishing work well: closing tickets on time, passing QA first time, unblocking others, and
        delivering sprints and projects as planned.
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading credits…</p>}>
        <CreditsView searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const SCOPE_TITLES: Record<CreditScope, { title: string; hint: string; chip: string }> = {
  person: {
    title: 'For your tickets',
    hint: 'Paid to the assignee',
    chip: 'bg-brand-50 text-brand-800 ring-brand-200',
  },
  team: {
    title: 'For sprints',
    hint: 'Paid to the Scrum Masters',
    chip: 'bg-violet-50 text-violet-800 ring-violet-200',
  },
  project: {
    title: 'For projects',
    hint: 'Paid to the Scrum Masters and the Manager',
    chip: 'bg-teal-50 text-teal-800 ring-teal-200',
  },
};

/** Podium order: 2nd, 1st, 3rd, with 1st tallest. */
const PODIUM = [
  { place: 2, height: 'h-20', ring: 'ring-zinc-300', base: 'from-zinc-100 to-zinc-50' },
  { place: 1, height: 'h-28', ring: 'ring-amber-300', base: 'from-amber-100 to-amber-50' },
  { place: 3, height: 'h-14', ring: 'ring-orange-300', base: 'from-orange-100 to-orange-50' },
] as const;

async function CreditsView({ searchParams }: { searchParams: Props['searchParams'] }) {
  const user = await requireUser();
  const query = await searchParams;
  const period = LEADERBOARD_PERIODS.find((value) => value === query.period) ?? 'month';
  const projects = await listCreditProjects();
  const project = projects.find((item) => item.code === query.project) ?? null;
  const [board, mine, settings, monthBoard] = await Promise.all([
    getLeaderboard({ period, projectId: project?.id ?? null, limit: LEADERBOARD_SIZE }),
    getPersonCredits(user.id, 6),
    getCreditSettings(),
    getLeaderboard({ period: 'month', projectId: null, limit: 500 }),
  ]);
  const myRank = monthBoard.find((row) => row.personId === user.id)?.rank ?? null;
  const hrefFor = (next: { period?: LeaderboardPeriod; project?: string | null }) => {
    const params = new URLSearchParams();
    const p = next.period ?? period;
    const code = next.project === undefined ? project?.code : next.project;
    if (p !== 'month') params.set('period', p);
    if (code) params.set('project', code);
    const text = params.toString();
    return text ? `/credits?${text}` : '/credits';
  };
  const ruleLabel = (id: string) => CREDIT_RULES.find((rule) => rule.id === id)?.label ?? id;
  const top = board[0]?.points ?? 0;
  const podium = board.filter((row) => row.rank <= 3);
  const rest = board.filter((row) => row.rank > 3);
  const personLink = (row: (typeof board)[number], className: string) =>
    row.person ? (
      <Link href={`/people/${row.personId}`} className={`hover:underline ${className}`}>
        {row.person.name}
      </Link>
    ) : (
      <span className={className}>Former user</span>
    );

  return (
    <>
      {/* You: points, rank and your latest credits. */}
      <section aria-labelledby="mine-heading" className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-400 via-orange-400 to-brand-600 p-6 text-white shadow-card">
          <h2 id="mine-heading" className="text-sm font-semibold text-white/90">
            Your credit points
          </h2>
          <p className="mt-2 flex items-end gap-2">
            <span className="text-5xl leading-none font-bold tabular-nums">{mine.thisMonth}</span>
            <span className="pb-1 text-sm text-white/90">this month</span>
          </p>
          <dl className="mt-5 flex flex-wrap gap-2 text-sm">
            <div className="rounded-full bg-white/20 px-3 py-1 ring-1 ring-white/30 backdrop-blur">
              <dt className="inline">All time </dt>
              <dd className="inline font-bold tabular-nums">{mine.total}</dd>
            </div>
            <div className="rounded-full bg-white/20 px-3 py-1 ring-1 ring-white/30 backdrop-blur">
              <dt className="inline">Rank this month </dt>
              <dd className="inline font-bold tabular-nums">{myRank === null ? '—' : `#${myRank}`}</dd>
            </div>
          </dl>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 -right-4 text-[9rem] leading-none text-white/15 select-none"
          >
            ★
          </span>
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-tile">
          <h3 className="text-sm font-bold text-zinc-900">Your latest credits</h3>
          {mine.recent.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-600">
              None yet. Close a ticket on time or resolve someone’s blocker to earn your first.
            </p>
          ) : (
            <ol className="mt-3 space-y-2">
              {mine.recent.map((credit, index) => (
                <li key={index} className="flex items-center gap-3 text-sm">
                  <span className="flex h-8 min-w-12 items-center justify-center rounded-full bg-green-50 px-2 text-xs font-bold text-green-800 ring-1 ring-green-200 tabular-nums">
                    +{credit.points}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-zinc-900">{ruleLabel(credit.ruleId)}</span>
                    <span className="block truncate text-xs text-zinc-600">
                      {credit.href ? (
                        <Link href={credit.href} className="text-brand-800 hover:underline">
                          {credit.subject}
                        </Link>
                      ) : (
                        credit.subject
                      )}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500">{formatDateTime(credit.at)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {/* Leaderboard. */}
      <section
        aria-labelledby="leaderboard-heading"
        className="mt-6 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-tile sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="leaderboard-heading" className="flex items-center gap-2 text-base font-bold text-zinc-900">
            <span aria-hidden="true">🏆</span>
            Leaderboard
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Period">
              <ul className="flex rounded-full bg-zinc-100 p-1">
                {LEADERBOARD_PERIODS.map((value) => (
                  <li key={value}>
                    <Link
                      href={hrefFor({ period: value })}
                      aria-current={value === period ? 'page' : undefined}
                      className={`inline-block rounded-full px-3.5 py-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                        value === period ? 'bg-white text-brand-900 shadow-tile' : 'text-zinc-700 hover:text-zinc-900'
                      }`}
                    >
                      {PERIOD_LABELS[value]}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <form action="/credits" className="flex items-center gap-1.5">
              {period !== 'month' && <input type="hidden" name="period" value={period} />}
              <label htmlFor="credits-project" className="sr-only">
                Project
              </label>
              <span className="relative inline-flex items-center">
                <select
                  id="credits-project"
                  name="project"
                  defaultValue={project?.code ?? ''}
                  className="appearance-none rounded-full border border-zinc-200 bg-white py-1.5 pr-9 pl-4 text-sm text-zinc-900 shadow-tile focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  <option value="">All projects</option>
                  {projects.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  className="pointer-events-none absolute right-3.5 text-zinc-500"
                >
                  <path
                    d="M3 4.5 6 7.5l3-3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <button
                type="submit"
                className="rounded-full bg-brand-700 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                Show
              </button>
            </form>
          </div>
        </div>

        {board.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-8 text-center text-sm text-zinc-700">
            No credits {period === 'all' ? 'yet' : PERIOD_LABELS[period].toLowerCase()}
            {project ? ` in ${project.name}` : ''}. Close a ticket, resolve a blocker or complete a sprint to get on the
            board.
          </p>
        ) : (
          <>
            {/* Podium: the top three. */}
            <ol aria-label="Top three" className="mx-auto mt-6 grid max-w-2xl grid-cols-3 items-end gap-3">
              {PODIUM.map((spot) => {
                const row = podium.find((item) => item.rank === spot.place);
                if (!row) return <li key={spot.place} aria-hidden="true" />;
                const isMe = row.personId === user.id;
                return (
                  <li key={spot.place} className="flex flex-col items-center text-center">
                    <span aria-hidden="true" className="text-2xl">
                      {MEDALS[spot.place - 1]}
                    </span>
                    <span className={`mt-1 rounded-full ring-4 ${spot.ring}`}>
                      <Avatar
                        userId={row.personId}
                        name={row.person?.name ?? 'Former user'}
                        avatar={row.person?.avatar}
                        size="lg"
                      />
                    </span>
                    <p className="mt-2 max-w-full truncate text-sm font-semibold">
                      {personLink(row, 'text-zinc-900')}
                      {isMe && <span className="ml-1 text-xs font-semibold text-brand-800">(you)</span>}
                    </p>
                    <p className="text-xs text-zinc-600">
                      <span className="sr-only">Rank {row.rank}, </span>
                      <span className="text-base font-bold text-zinc-900 tabular-nums">{row.points}</span> pts ·{' '}
                      {row.awards} {row.awards === 1 ? 'credit' : 'credits'}
                    </p>
                    <div
                      aria-hidden="true"
                      className={`mt-2 flex w-full items-start justify-center rounded-t-xl bg-gradient-to-b pt-2 text-lg font-bold text-zinc-700 ${spot.height} ${spot.base}`}
                    >
                      {spot.place}
                    </div>
                  </li>
                );
              })}
            </ol>

            {rest.length > 0 && (
              <ol aria-label="Everyone else" className="mt-6 space-y-1.5" start={4}>
                {rest.map((row) => {
                  const isMe = row.personId === user.id;
                  return (
                    <li
                      key={row.personId}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${
                        isMe ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <span className="w-7 text-center font-semibold text-zinc-500 tabular-nums">
                        <span className="sr-only">Rank </span>
                        {row.rank}
                      </span>
                      <Avatar
                        userId={row.personId}
                        name={row.person?.name ?? 'Former user'}
                        avatar={row.person?.avatar}
                      />
                      <span className="w-40 min-w-0 truncate sm:w-56">
                        {personLink(row, 'font-medium text-zinc-900')}
                        {isMe && <span className="ml-1 text-xs font-semibold text-brand-800">(you)</span>}
                      </span>
                      <span
                        aria-hidden="true"
                        className="hidden h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 sm:block"
                      >
                        <span
                          className="block h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-700"
                          style={{ width: `${top > 0 ? Math.max(3, (row.points / top) * 100) : 0}%` }}
                        />
                      </span>
                      <span className="ml-auto w-24 text-right text-xs text-zinc-600">
                        <span className="text-sm font-bold text-zinc-900 tabular-nums">{row.points}</span> pts
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
      </section>

      {/* Rules. */}
      <section
        aria-labelledby="rules-heading"
        className="mt-6 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-tile sm:p-6"
      >
        <h2 id="rules-heading" className="flex items-center gap-2 text-base font-bold text-zinc-900">
          <span aria-hidden="true">✨</span>
          How to earn credits
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Closing a ticket pays its credits and reopening takes them back. Sprint and project credits go to the
          project’s Scrum Masters, or to the Manager who completes it when there are none.
          {settings.updatedAt ? ` Values last changed ${formatDateTime(settings.updatedAt)}.` : ''}
        </p>
        {canEditCreditRules(user) ? (
          <div className="mt-4">
            <CreditRulesForm
              rules={CREDIT_RULES.map((rule) => ({
                id: rule.id,
                label: rule.label,
                when: rule.when,
                scope: rule.scope,
                points: settings.values[rule.id],
                perStoryPoint: Boolean(rule.perStoryPoint),
                inactiveReason: rule.inactiveReason ?? null,
              }))}
              blockerSlaHours={settings.blockerSlaHours}
              action={saveCreditRules}
            />
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            {(Object.keys(SCOPE_TITLES) as CreditScope[]).map((scope) => {
              const rules = CREDIT_RULES.filter((rule) => rule.scope === scope);
              if (rules.length === 0) return null;
              return (
                <div key={scope}>
                  <h3 className="flex items-baseline gap-2 text-sm font-semibold text-zinc-900">
                    {SCOPE_TITLES[scope].title}
                    <span className="text-xs font-normal text-zinc-500">{SCOPE_TITLES[scope].hint}</span>
                  </h3>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {rules.map((rule) => (
                      <li
                        key={rule.id}
                        className={`flex items-start gap-3 rounded-xl border p-3 ${
                          rule.inactiveReason
                            ? 'border-dashed border-zinc-300 bg-zinc-50/60'
                            : 'border-zinc-200 bg-white'
                        }`}
                      >
                        <span
                          className={`flex h-9 min-w-11 shrink-0 flex-col items-center justify-center rounded-lg px-1.5 text-sm font-bold ring-1 tabular-nums ${
                            rule.inactiveReason ? 'bg-zinc-100 text-zinc-500 ring-zinc-200' : SCOPE_TITLES[scope].chip
                          }`}
                        >
                          {rule.inactiveReason ? '—' : `+${settings.values[rule.id]}`}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-zinc-900">
                            {rule.label}
                            {rule.perStoryPoint && !rule.inactiveReason && (
                              <span className="ml-1 text-xs font-normal text-zinc-500">per story point</span>
                            )}
                          </span>
                          <span className="block text-xs text-zinc-600">
                            {rule.inactiveReason ??
                              (rule.id === 'blocker_sla'
                                ? `${rule.when} (${settings.blockerSlaHours} hours)`
                                : rule.when)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
