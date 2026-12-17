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
import { CREDIT_RULES, SCOPE_LABELS } from '@/lib/credits/rules';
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
      <h1 className="text-2xl font-semibold text-zinc-900">Credit points</h1>
      <p className="mt-1 max-w-3xl text-sm text-zinc-700">
        Earned for finishing work well: closing tickets on time, passing QA first time, unblocking others, and
        delivering sprints and projects as planned.
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-600">Loading credits…</p>}>
        <CreditsView searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CreditsView({ searchParams }: { searchParams: Props['searchParams'] }) {
  const user = await requireUser();
  const query = await searchParams;
  const period = LEADERBOARD_PERIODS.find((value) => value === query.period) ?? 'month';
  const projects = await listCreditProjects();
  const project = projects.find((item) => item.code === query.project) ?? null;
  const [board, mine, settings] = await Promise.all([
    getLeaderboard({ period, projectId: project?.id ?? null, limit: LEADERBOARD_SIZE }),
    getPersonCredits(user.id, 8),
    getCreditSettings(),
  ]);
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

  return (
    <>
      <section aria-labelledby="mine-heading" className="mt-6">
        <h2 id="mine-heading" className="sr-only">
          Your credit points
        </h2>
        <dl className="flex flex-wrap gap-4">
          <div className="rounded-xl bg-brand-50 px-5 py-3">
            <dt className="text-xs font-semibold text-brand-900 uppercase">Your points this month</dt>
            <dd className="text-3xl font-semibold text-brand-900">{mine.thisMonth}</dd>
          </div>
          <div className="rounded-xl bg-zinc-50 px-5 py-3">
            <dt className="text-xs font-semibold text-zinc-700 uppercase">All time</dt>
            <dd className="text-3xl font-semibold text-zinc-900">{mine.total}</dd>
          </div>
        </dl>
        {mine.recent.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-medium text-brand-800">Your latest credits</summary>
            <ul className="mt-2 space-y-1">
              {mine.recent.map((credit, index) => (
                <li key={index} className="flex flex-wrap gap-x-2 text-zinc-800">
                  <span className="font-semibold text-green-800">+{credit.points}</span>
                  <span>{ruleLabel(credit.ruleId)}</span>
                  <span>·</span>
                  {credit.href ? (
                    <Link href={credit.href} className="text-brand-800 hover:underline">
                      {credit.subject}
                    </Link>
                  ) : (
                    <span>{credit.subject}</span>
                  )}
                  <span className="text-zinc-600">{formatDateTime(credit.at)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="leaderboard-heading" className="mt-8">
        <h2 id="leaderboard-heading" className="text-base font-semibold text-zinc-900">
          Leaderboard
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <nav aria-label="Period">
            <ul className="flex gap-1">
              {LEADERBOARD_PERIODS.map((value) => (
                <li key={value}>
                  <Link
                    href={hrefFor({ period: value })}
                    aria-current={value === period ? 'page' : undefined}
                    className={`inline-block rounded-full px-3 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                      value === period
                        ? 'bg-brand-700 font-semibold text-white'
                        : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    {PERIOD_LABELS[value]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <form action="/credits" className="flex items-center gap-2">
            {period !== 'month' && <input type="hidden" name="period" value={period} />}
            <label htmlFor="credits-project" className="text-sm text-zinc-800">
              Project
            </label>
            <select
              id="credits-project"
              name="project"
              defaultValue={project?.code ?? ''}
              className="rounded-md border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
            >
              <option value="">All projects</option>
              {projects.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Show
            </button>
          </form>
        </div>

        {board.length === 0 ? (
          <p className="mt-4 rounded-md bg-zinc-50 px-4 py-3 text-sm text-zinc-800">
            No credits {period === 'all' ? 'yet' : PERIOD_LABELS[period].toLowerCase()}
            {project ? ` in ${project.name}` : ''}. Close a ticket, resolve a blocker or complete a sprint to get on the
            board.
          </p>
        ) : (
          <table className="mt-4 w-full max-w-3xl text-left text-sm">
            <caption className="sr-only">
              Leaderboard, {PERIOD_LABELS[period].toLowerCase()}
              {project ? `, ${project.name}` : ''}
            </caption>
            <thead className="border-b border-zinc-200 text-xs text-zinc-600 uppercase">
              <tr>
                <th scope="col" className="w-16 py-2 font-semibold">
                  Rank
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Person
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Credits
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Points
                </th>
              </tr>
            </thead>
            <tbody>
              {board.map((row) => {
                const isMe = row.personId === user.id;
                const name = row.person?.name ?? 'Former user';
                return (
                  <tr key={row.personId} className={`border-b border-zinc-100 ${isMe ? 'bg-brand-50' : ''}`}>
                    <td className="py-2 font-semibold text-zinc-900">
                      {row.rank <= MEDALS.length ? (
                        <>
                          <span aria-hidden="true">{MEDALS[row.rank - 1]} </span>
                          {row.rank}
                        </>
                      ) : (
                        row.rank
                      )}
                    </td>
                    <td className="py-2">
                      <span className="flex items-center gap-2">
                        <Avatar userId={row.personId} name={name} avatar={row.person?.avatar} />
                        {row.person ? (
                          <Link href={`/people/${row.personId}`} className="text-zinc-900 hover:underline">
                            {name}
                          </Link>
                        ) : (
                          <span className="text-zinc-700">{name}</span>
                        )}
                        {isMe && <span className="text-xs font-semibold text-brand-800">(you)</span>}
                      </span>
                    </td>
                    <td className="py-2 text-right text-zinc-700">{row.awards}</td>
                    <td className="py-2 text-right font-semibold text-zinc-900">{row.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="rules-heading" className="mt-10 max-w-4xl">
        <h2 id="rules-heading" className="text-base font-semibold text-zinc-900">
          How to earn credits
        </h2>
        <p className="mt-1 text-sm text-zinc-700">
          Ticket credits go to the assignee; closing pays them and reopening takes them back. Sprint and project credits
          go to the project’s Scrum Masters (or the Manager who completes it when there are none).
          {settings.updatedAt ? ` Values last changed ${formatDateTime(settings.updatedAt)}.` : ''}
        </p>
        {canEditCreditRules(user) ? (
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
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">Credit point rules</caption>
              <thead className="border-b border-zinc-200 text-xs text-zinc-600 uppercase">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Rule
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Earned by
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
                    Points
                  </th>
                </tr>
              </thead>
              <tbody>
                {CREDIT_RULES.map((rule) => (
                  <tr key={rule.id} className="border-b border-zinc-100 align-top">
                    <td className="py-2 pr-4">
                      <span className="font-medium text-zinc-900">{rule.label}</span>
                      <p className="text-xs text-zinc-600">
                        {rule.inactiveReason ??
                          (rule.id === 'blocker_sla' ? `${rule.when} (${settings.blockerSlaHours} hours)` : rule.when)}
                      </p>
                    </td>
                    <td className="py-2 pr-4 text-zinc-800">{SCOPE_LABELS[rule.scope]}</td>
                    <td className="py-2 text-right font-semibold whitespace-nowrap text-zinc-900">
                      {rule.inactiveReason ? '—' : settings.values[rule.id]}
                      {rule.perStoryPoint && !rule.inactiveReason && (
                        <span className="ml-1 text-xs font-normal text-zinc-600">per point</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
