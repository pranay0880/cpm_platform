'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  acceptEstimate,
  castVote,
  checkPokerVersion,
  endSession,
  openItem,
  revealIfTimeUp,
  revealVotes,
  skipItem,
  voteAgain,
  type PokerActionState,
} from '@/app/(app)/projects/[code]/poker/actions';
import type { PokerItemView, PokerView } from '@/lib/services/poker';
import { cardLabel, cardName, POKER_CARDS } from '@/lib/poker/cards';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

/** How often an open session page checks for votes and moves by others. */
const POLL_MS = 2000;
const NUMBER_CARDS = POKER_CARDS.filter((card) => /^\d+$/.test(card)).map(Number);

const ITEM_STATE: Record<PokerItemView['state'], { label: string; className: string }> = {
  pending: { label: 'Waiting', className: 'bg-zinc-100 text-zinc-700' },
  voting: { label: 'Voting', className: 'bg-blue-100 text-blue-900' },
  revealed: { label: 'Revealed', className: 'bg-violet-100 text-violet-900' },
  estimated: { label: 'Estimated', className: 'bg-green-100 text-green-900' },
  skipped: { label: 'Skipped', className: 'bg-amber-100 text-amber-900' },
};

const buttonClass =
  'rounded-md px-3 py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-60';
const primary = `${buttonClass} bg-brand-700 text-white hover:bg-brand-800`;
const secondary = `${buttonClass} border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50`;

/** A playing card: face down (voted, hidden), face up (value) or an empty slot. */
function Card({
  value,
  faceDown = false,
  small = false,
}: {
  value: string | null;
  faceDown?: boolean;
  small?: boolean;
}) {
  const size = small ? 'h-10 w-7 text-sm' : 'h-14 w-10 text-lg';
  if (faceDown) {
    return (
      <span
        aria-hidden="true"
        className={`${size} inline-flex items-center justify-center rounded-md border-2 border-brand-700 bg-[repeating-linear-gradient(45deg,var(--color-brand-600)_0_4px,var(--color-brand-700)_4px_8px)]`}
      />
    );
  }
  if (value === null) {
    return (
      <span aria-hidden="true" className={`${size} inline-block rounded-md border-2 border-dashed border-zinc-300`} />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${size} inline-flex items-center justify-center rounded-md border-2 border-zinc-300 bg-white font-bold text-zinc-900`}
    >
      {cardLabel(value)}
    </span>
  );
}

/** "1:42 left", amber in the last 30 seconds, red when time is up. */
function Countdown({ secondsLeft }: { secondsLeft: number | null }) {
  if (secondsLeft === null) {
    return null;
  }
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, '0');
  const tone =
    secondsLeft === 0
      ? 'bg-red-100 text-red-800'
      : secondsLeft <= 30
        ? 'bg-amber-100 text-amber-900'
        : 'bg-zinc-100 text-zinc-800';
  return (
    <p className="mb-3">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${tone}`}
      >
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="8" cy="8.5" r="5.5" />
          <path d="M8 5.5v3l2 1.5M6.5 1.5h3" strokeLinecap="round" />
        </svg>
        {secondsLeft === 0 ? 'Time is up' : `${minutes}:${seconds} left`}
      </span>
      {/* Announced only at the key moments, not every second. */}
      <span className="sr-only" aria-live="polite">
        {secondsLeft === 0 ? 'Time is up.' : secondsLeft === 30 ? '30 seconds left.' : ''}
      </span>
    </p>
  );
}

export function PokerRoom({ view }: { view: PokerView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [accept, setAccept] = useState<number | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const endsAt = view.votingEndsAt ? Date.parse(view.votingEndsAt) : null;
  const secondsLeft = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const timeUp = secondsLeft === 0;

  // Tick the countdown once a second while an item is open for voting.
  useEffect(() => {
    if (endsAt === null) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  // When time runs out, ask the server to turn the cards over (it checks the time itself). Once per round.
  const askedReveal = useRef<string | null>(null);
  useEffect(() => {
    if (timeUp && view.votingEndsAt && askedReveal.current !== view.votingEndsAt) {
      askedReveal.current = view.votingEndsAt;
      void revealIfTimeUp(view.id);
    }
  }, [timeUp, view.id, view.votingEndsAt]);

  // The session just ended (last item estimated or skipped, or "End session"): back to the session list.
  const lastState = useRef(view.state);
  useEffect(() => {
    if (lastState.current === 'active' && view.state === 'ended') {
      router.push(`/projects/${view.project.projectCode}/poker?ended=${view.id}`);
    }
    lastState.current = view.state;
  }, [router, view.id, view.project.projectCode, view.state]);

  // Reload when someone votes, reveals or moves on (only while the tab is visible and the session is live).
  useEffect(() => {
    if (view.state !== 'active') {
      return;
    }
    let stopped = false;
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible' || stopped) {
        return;
      }
      const version = await checkPokerVersion(view.id).catch(() => view.version);
      if (!stopped && version !== view.version) {
        router.refresh();
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [router, view.id, view.state, view.version]);

  const act = (run: () => Promise<PokerActionState>) => {
    setError(null);
    startTransition(async () => {
      const result = await run();
      if (result.error) {
        setError(result.error);
      }
    });
  };

  const current = view.current;
  const control = view.isFacilitator;
  const votedCount = view.voters.filter((voter) => voter.voted).length;
  const summary = view.summary;
  const acceptValue = accept ?? summary?.suggested ?? NUMBER_CARDS[0] ?? 1;
  const remaining = view.items.filter((item) => item.state === 'pending' || item.state === 'voting').length;
  const lowVoters = summary?.wideSpread
    ? view.voters.filter((voter) => voter.value === String(summary.min)).map((voter) => voter.person.name)
    : [];
  const highVoters = summary?.wideSpread
    ? view.voters.filter((voter) => voter.value === String(summary.max)).map((voter) => voter.person.name)
    : [];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-zinc-900">{view.name}</h1>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            view.state === 'active' ? 'bg-green-100 text-green-900' : 'bg-zinc-100 text-zinc-700'
          }`}
        >
          {view.state === 'active' ? 'Live' : 'Ended'}
        </span>
        {control && view.state === 'active' && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setConfirmEnd(true)}
            className={`${secondary} ml-auto`}
          >
            End session
          </button>
        )}
      </div>
      <ConfirmDialog
        open={confirmEnd}
        title="End this session?"
        message="Voting stops for everyone. Items that weren’t estimated keep their current points."
        confirmLabel="End session"
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => {
          setConfirmEnd(false);
          act(() => endSession(view.id));
        }}
      />
      <p className="mt-1 text-sm text-zinc-700">
        Facilitator: {view.facilitator?.name ?? 'Former user'} ·{' '}
        <Link href={`/projects/${view.project.projectCode}/poker`} className="text-brand-800 hover:underline">
          All sessions
        </Link>
      </p>
      {!view.isParticipant && view.state === 'active' && (
        <p className="mt-2 rounded-md bg-zinc-100 px-3 py-2 text-sm text-zinc-800">
          You’re watching. Only invited voters can pick a card.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* The table: the item being estimated, the cards and the result. */}
        <section aria-labelledby="poker-current" className="min-w-0 rounded-md border border-zinc-200">
          {view.state === 'ended' || !current ? (
            <div className="px-5 py-5">
              <h2 id="poker-current" className="text-base font-semibold text-zinc-900">
                Session ended
              </h2>
              <p className="mt-1 text-sm text-zinc-700">
                {view.items.filter((item) => item.state === 'estimated').length} of {view.items.length} items estimated.
                The results are in the list on the right.
              </p>
            </div>
          ) : (
            <>
              <div className="border-b border-zinc-200 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                  <span>
                    Item {current.index + 1} of {view.items.length}
                  </span>
                  <span>· Round {current.round}</span>
                  <span className={`rounded px-1.5 py-0.5 font-semibold ${ITEM_STATE[current.state].className}`}>
                    {ITEM_STATE[current.state].label}
                  </span>
                  <span>· Now: {current.currentPoints === null ? 'no estimate' : `${current.currentPoints} pts`}</span>
                </div>
                <h2 id="poker-current" className="mt-1.5 flex items-start gap-2 text-lg font-semibold text-zinc-900">
                  <span className="mt-1">
                    <TaskTypeIcon type={current.type} />
                  </span>
                  <span>
                    <Link
                      href={`/tasks/${current.taskCode}`}
                      target="_blank"
                      className="text-brand-800 hover:underline"
                    >
                      {current.taskCode}
                    </Link>{' '}
                    {current.title}
                  </span>
                </h2>
                {current.description && (
                  <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-sm text-zinc-800">
                    {current.description}
                  </p>
                )}
                {current.acceptanceCriteria && (
                  <div className="mt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">Acceptance criteria</h3>
                    <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-sm text-zinc-800">
                      {current.acceptanceCriteria}
                    </p>
                  </div>
                )}
              </div>

              {current.state === 'voting' && (
                <div className="px-5 py-4">
                  {view.isParticipant ? (
                    <>
                      <Countdown secondsLeft={secondsLeft} />
                      <h3 className="text-sm font-semibold text-zinc-900">
                        Pick your card{' '}
                        <span className="font-normal text-zinc-600">
                          {view.myVote
                            ? `· your vote: ${cardName(view.myVote)} (you can change it)`
                            : '· others can’t see it'}
                        </span>
                      </h3>
                      <div role="group" aria-label="Cards" className="mt-3 flex flex-wrap gap-2">
                        {POKER_CARDS.map((card) => {
                          const chosen = view.myVote === card;
                          return (
                            <button
                              key={card}
                              type="button"
                              aria-pressed={chosen}
                              aria-label={cardName(card)}
                              disabled={pending || timeUp}
                              onClick={() => act(() => castVote(view.id, card))}
                              className={`flex h-20 w-14 items-center justify-center rounded-lg border-2 text-xl font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70 ${
                                chosen
                                  ? '-translate-y-1.5 border-brand-700 bg-brand-700 text-white shadow-md'
                                  : 'border-zinc-300 bg-white text-zinc-900 hover:-translate-y-1 hover:border-brand-600'
                              }`}
                            >
                              {cardLabel(card)}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <>
                      <Countdown secondsLeft={secondsLeft} />
                      <p className="text-sm text-zinc-700">Voting in progress…</p>
                    </>
                  )}
                  {timeUp && votedCount === 0 && (
                    <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Time is up and nobody voted. The facilitator can vote again or skip this item.
                    </p>
                  )}
                  {control && (
                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4">
                      <button
                        type="button"
                        disabled={pending || votedCount === 0}
                        onClick={() => act(() => revealVotes(view.id))}
                        className={primary}
                      >
                        Reveal cards
                      </button>
                      {timeUp && votedCount === 0 && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => act(() => voteAgain(view.id))}
                          className={secondary}
                        >
                          Vote again
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act(() => skipItem(view.id))}
                        className={secondary}
                      >
                        Skip item
                      </button>
                      <span className="text-sm text-zinc-700">
                        {votedCount} of {view.voters.length} voted
                      </span>
                    </div>
                  )}
                </div>
              )}

              {(current.state === 'revealed' || current.state === 'estimated') && summary && (
                <div className="px-5 py-4">
                  <h3 className="text-sm font-semibold text-zinc-900">Result</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: 'Average', value: summary.average ?? '—' },
                      { label: 'Most common', value: summary.mode ?? '—' },
                      { label: 'Range', value: summary.min === null ? '—' : `${summary.min}–${summary.max}` },
                      { label: 'Suggested', value: summary.suggested ?? '—' },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-md border border-zinc-200 px-3 py-2">
                        <dt className="text-xs text-zinc-600">{stat.label}</dt>
                        <dd className="text-xl font-semibold text-zinc-900">{stat.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {(summary.unsure > 0 || summary.coffee > 0) && (
                    <p className="mt-2 text-xs text-zinc-600">
                      {summary.unsure > 0 && `${summary.unsure} not sure`}
                      {summary.unsure > 0 && summary.coffee > 0 && ' · '}
                      {summary.coffee > 0 && `${summary.coffee} asked for a break`}
                    </p>
                  )}
                  {summary.wideSpread && (
                    <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Votes are far apart ({summary.min} to {summary.max}). Ask {lowVoters.join(', ')} and{' '}
                      {highVoters.join(', ')} to explain, then vote again if needed.
                    </p>
                  )}

                  {control && current.state === 'revealed' && (
                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4">
                      <label htmlFor="poker-accept" className="text-sm text-zinc-800">
                        Estimate
                      </label>
                      <select
                        id="poker-accept"
                        value={acceptValue}
                        onChange={(event) => setAccept(Number(event.target.value))}
                        className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                      >
                        {NUMBER_CARDS.map((card) => (
                          <option key={card} value={card}>
                            {card} {card === summary.suggested ? '(suggested)' : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          act(async () => {
                            const result = await acceptEstimate(view.id, acceptValue);
                            if (!result.error) {
                              setAccept(null);
                            }
                            return result;
                          })
                        }
                        className={primary}
                      >
                        Accept {acceptValue} pts
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act(() => voteAgain(view.id))}
                        className={secondary}
                      >
                        Vote again
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act(() => skipItem(view.id))}
                        className={secondary}
                      >
                        Skip item
                      </button>
                    </div>
                  )}
                  {current.state === 'estimated' && (
                    <p className="mt-4 text-sm text-green-900">
                      Estimated at {current.finalPoints} pts.{' '}
                      {remaining === 0 ? 'All items are done — the facilitator can end the session.' : ''}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        <aside className="space-y-6">
          {view.state === 'active' && current && (
            <section aria-labelledby="poker-voters" className="rounded-md border border-zinc-200">
              <h2
                id="poker-voters"
                className="border-b border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-900"
              >
                Voters{' '}
                <span className="font-normal text-zinc-600">
                  · {votedCount} of {view.voters.length} voted
                </span>
              </h2>
              <ul className="divide-y divide-zinc-100">
                {view.voters.map((voter) => {
                  const revealed = current.state === 'revealed' || current.state === 'estimated';
                  const status = revealed
                    ? voter.value
                      ? cardName(voter.value)
                      : 'Didn’t vote'
                    : voter.voted
                      ? 'Voted'
                      : 'Thinking…';
                  return (
                    <li key={voter.person.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate text-zinc-900">
                        {voter.person.name}
                        {voter.person.id === view.facilitator?.id && (
                          <span className="ml-1 text-xs text-zinc-600">(facilitator)</span>
                        )}
                      </span>
                      <span className="sr-only">{status}</span>
                      {revealed ? (
                        <Card value={voter.value} small />
                      ) : voter.voted ? (
                        <Card value={null} faceDown small />
                      ) : (
                        <Card value={null} small />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section aria-labelledby="poker-items" className="rounded-md border border-zinc-200">
            <h2 id="poker-items" className="border-b border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-900">
              Items <span className="font-normal text-zinc-600">· {remaining} left</span>
            </h2>
            <ol className="divide-y divide-zinc-100">
              {view.items.map((item) => {
                const isCurrent = view.state === 'active' && current?.index === item.index;
                return (
                  <li key={item.index} className={`px-4 py-2 text-sm ${isCurrent ? 'bg-brand-50' : ''}`}>
                    <div className="flex items-center gap-2">
                      <TaskTypeIcon type={item.type} />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="mr-1.5 text-zinc-700">{item.taskCode}</span>
                        {item.title}
                      </span>
                      {item.state === 'estimated' ? (
                        <span className="shrink-0 font-semibold text-zinc-900">{item.finalPoints} pts</span>
                      ) : (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${ITEM_STATE[item.state].className}`}
                        >
                          {ITEM_STATE[item.state].label}
                        </span>
                      )}
                    </div>
                    {control && view.state === 'active' && !isCurrent && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act(() => openItem(view.id, item.index))}
                        className="mt-1 text-xs font-medium text-brand-800 hover:underline disabled:opacity-60"
                      >
                        {item.state === 'pending' ? 'Vote on this now' : 'Vote on this again'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
