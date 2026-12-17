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
        />
      </Suspense>
    </main>
  );
}

async function PokerHome({ code, ended }: { code: Promise<string>; ended: Promise<string | null> }) {
  const user = await requireUser();
  const projectCode = decodeURIComponent(await code);
  const endedId = await ended;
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

  return (
    <>
      <p className="text-sm text-zinc-700">{list.project.name}</p>
      <h1 className="text-2xl font-semibold text-zinc-900">Planning poker</h1>
      <ProjectTabs projectCode={projectCode} active="poker" />
      <p className="mt-3 max-w-3xl text-sm text-zinc-700">
        The team estimates items together: everyone picks a card in private, the facilitator reveals them all at once,
        the team talks through big differences, and the agreed points are written to the ticket.
      </p>

      {finished && (
        <p role="status" className="mt-4 rounded-md bg-green-50 px-4 py-3 text-sm text-green-900">
          <strong>{finished.name}</strong> has finished: {finished.estimated} of {finished.items}{' '}
          {finished.items === 1 ? 'item' : 'items'} estimated. The points are saved on the tickets.
        </p>
      )}

      <section aria-labelledby="poker-sessions" className="mt-6">
        <h2 id="poker-sessions" className="text-base font-semibold text-zinc-900">
          Sessions
        </h2>
        {list.sessions.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-700">No sessions yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-200 rounded-md border border-zinc-200">
            {[...active, ...past].map((session) => (
              <li key={session.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <Link
                  href={`/projects/${projectCode}/poker/${session.id}`}
                  className="font-medium text-brand-800 hover:underline"
                >
                  {session.name}
                </Link>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    session.state === 'active' ? 'bg-green-100 text-green-900' : 'bg-zinc-100 text-zinc-700'
                  }`}
                >
                  {session.state === 'active' ? 'Live' : 'Ended'}
                </span>
                <span className="text-zinc-700">
                  {session.estimated} of {session.items} estimated · {session.participants} voters
                </span>
                <span className="text-xs text-zinc-600">
                  {session.facilitator?.name ?? 'Former user'} · {formatDateTime(session.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {setup && (
        <section aria-labelledby="poker-start" className="mt-8">
          <h2 id="poker-start" className="text-base font-semibold text-zinc-900">
            Start a session
          </h2>
          <div className="mt-3">
            <PokerStartForm setup={setup} action={startPokerSession.bind(null, projectCode)} />
          </div>
        </section>
      )}
    </>
  );
}
