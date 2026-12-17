import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { canRunPoker } from '@/lib/auth/permissions';
import { getProjectRoles } from '@/lib/services/project-roles';
import { getPokerSetup, listPokerSessions } from '@/lib/services/poker';
import { formatDateTime } from '@/lib/format';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { PokerStartForm } from '@/components/poker/start-form';
import { startPokerSession } from './actions';

type Props = PageProps<'/projects/[code]/poker'>;

/** Sessions listed by default; the rest are one click away. */
const LATEST_SESSIONS = 3;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${(await params).code} planning poker` };
}

export default function PokerPage({ params, searchParams }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading planning poker…</p>}>
        <PokerHome
          code={params.then((value) => value.code)}
          ended={searchParams.then((value) => (typeof value.ended === 'string' ? value.ended : null))}
          showAll={searchParams.then((value) => value.sessions === 'all')}
        />
      </Suspense>
    </main>
  );
}

async function PokerHome({
  code,
  ended,
  showAll,
}: {
  code: Promise<string>;
  ended: Promise<string | null>;
  showAll: Promise<boolean>;
}) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const endedId = await ended;
  const all = await showAll;
  const canRun = canRunPoker(user, await getProjectRoles(projectCode));
  const [list, setup] = await Promise.all([
    listPokerSessions(projectCode),
    canRun ? getPokerSetup(projectCode) : Promise.resolve(null),
  ]);
  if (!list) {
    notFound();
  }
  const active = list.sessions.filter((session) => session.state === 'active');
  const past = list.sessions.filter((session) => session.state === 'ended');
  // Arriving from a session that just finished.
  const finished = endedId ? past.find((session) => session.id === endedId) : undefined;
  // Newest first; only the latest few unless asked for all.
  const newest = [...list.sessions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const shown = all ? newest : newest.slice(0, LATEST_SESSIONS);

  return (
    <>
      <p className="text-sm text-zinc-700">{list.project.name}</p>
      <h1 className="text-2xl font-semibold text-zinc-900">Planning poker</h1>
      <ProjectTabs projectCode={projectCode} active="poker" />

      {/* Hero: what planning poker is, in three steps, with a fan of cards. */}
      <section
        aria-label="How planning poker works"
        className="relative mt-6 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-violet-500 p-6 text-white shadow-card sm:p-8"
      >
        <div className="relative z-10 max-w-xl">
          <h2 className="text-xl font-bold sm:text-2xl">Estimate together, in minutes</h2>
          <p className="mt-1 text-sm text-white/85">
            Everyone picks a card in private, the facilitator reveals them all at once, the team talks through big
            differences, and the agreed points are written to the ticket.
          </p>
          <ol className="mt-5 flex flex-wrap gap-2 text-sm">
            {['Pick in private', 'Reveal together', 'Agree and save'].map((step, index) => (
              <li
                key={step}
                className="flex items-center gap-2 rounded-full bg-white/15 py-1 pr-3 pl-1 ring-1 ring-white/25 backdrop-blur"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-bold text-brand-800">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute -right-4 -bottom-10 hidden h-48 w-72 sm:block">
          {['1', '3', '5', '8', '13'].map((value, index) => (
            <span
              key={value}
              className="absolute bottom-0 left-1/2 flex h-28 w-20 origin-bottom items-start justify-start rounded-xl bg-white p-2 text-lg font-bold text-brand-800 shadow-lg ring-1 ring-black/5"
              style={{ transform: `translateX(-50%) rotate(${(index - 2) * 12}deg)` }}
            >
              {value}
            </span>
          ))}
        </div>
      </section>

      {finished && (
        <p
          role="status"
          className="mt-5 flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-950 ring-1 ring-green-200"
        >
          <span
            aria-hidden="true"
            className="flex h-5 w-5 items-center justify-center rounded-full bg-green-600 text-xs text-white"
          >
            ✓
          </span>
          <span>
            <strong>{finished.name}</strong> has finished: {finished.estimated} of {finished.items}{' '}
            {finished.items === 1 ? 'item' : 'items'} estimated. The points are saved on the tickets.
          </span>
        </p>
      )}

      <section aria-labelledby="poker-sessions" className="mt-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="poker-sessions" className="text-base font-bold text-zinc-900">
            Sessions
          </h2>
          {list.sessions.length > 0 && (
            <p className="text-xs text-zinc-600">
              {active.length} live · {past.length} ended
              {list.sessions.length > LATEST_SESSIONS && (
                <>
                  {' · '}
                  <Link
                    href={all ? `/projects/${projectCode}/poker` : `/projects/${projectCode}/poker?sessions=all`}
                    scroll={false}
                    className="font-medium text-brand-800 hover:underline"
                  >
                    {all ? `Show latest ${LATEST_SESSIONS}` : `Show all ${list.sessions.length}`}
                  </Link>
                </>
              )}
            </p>
          )}
        </div>
        {list.sessions.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-6 text-center text-sm text-zinc-700">
            No sessions yet.{setup ? ' Start the first one below.' : ''}
          </p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((session) => {
              const live = session.state === 'active';
              const percent = session.items > 0 ? Math.round((session.estimated / session.items) * 100) : 0;
              return (
                <li
                  key={session.id}
                  className={`relative flex flex-col rounded-2xl border bg-white p-4 shadow-tile transition hover:-translate-y-px hover:shadow-card ${
                    live ? 'border-green-200' : 'border-zinc-200/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 text-sm font-semibold text-zinc-900">
                      <Link
                        href={`/projects/${projectCode}/poker/${session.id}`}
                        className="after:absolute after:inset-0 after:rounded-2xl hover:text-brand-800 focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-700"
                      >
                        {session.name}
                      </Link>
                    </h3>
                    {live ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-900 ring-1 ring-green-200">
                        <span aria-hidden="true" className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-60 motion-safe:animate-ping" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-green-600" />
                        </span>
                        Live
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">
                        Ended
                      </span>
                    )}
                  </div>
                  <p className="mt-3 flex items-baseline justify-between text-xs text-zinc-600">
                    <span>
                      <span className="text-base font-bold text-zinc-900">{session.estimated}</span> of {session.items}{' '}
                      estimated
                    </span>
                    <span>{percent}%</span>
                  </p>
                  <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className={`h-full rounded-full ${live ? 'bg-green-500' : 'bg-brand-600'}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                    <span>
                      👥 {session.participants} {session.participants === 1 ? 'voter' : 'voters'}
                    </span>
                    <span>{session.facilitator?.name ?? 'Former user'}</span>
                    <span>{formatDateTime(session.createdAt)}</span>
                  </p>
                  <span
                    aria-hidden="true"
                    className={`mt-4 inline-flex w-fit items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      live ? 'bg-green-600 text-white' : 'bg-brand-50 text-brand-800'
                    }`}
                  >
                    {live ? 'Join session' : 'View results'} →
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {setup && (
        <section
          aria-labelledby="poker-start"
          className="mt-8 rounded-2xl border border-zinc-200/70 bg-white p-6 shadow-tile"
        >
          <h2 id="poker-start" className="text-base font-bold text-zinc-900">
            Start a session
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600">
            Pick what to estimate and who votes. You can facilitate and vote.
          </p>
          <div className="mt-5">
            <PokerStartForm setup={setup} action={startPokerSession.bind(null, projectCode)} />
          </div>
        </section>
      )}
    </>
  );
}
