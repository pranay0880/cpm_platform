'use client';

import { useActionState, useRef, useState, type ReactNode } from 'react';
import type { PokerActionState } from '@/app/(app)/projects/[code]/poker/actions';
import type { PokerSetup } from '@/lib/services/poker';
import { TaskTypeIcon } from '@/components/tasks/task-icons';
import { Avatar } from '@/components/people/avatar';

function Step({
  number,
  title,
  hint,
  aside,
  children,
}: {
  number: number;
  title: string;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-800 ring-1 ring-brand-200"
        >
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-zinc-900">{title}</p>
          {hint && <p className="text-xs text-zinc-600">{hint}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

const pill = 'rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700 tabular-nums';
const linkButton =
  'rounded-md px-1.5 py-0.5 text-xs font-medium text-brand-800 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';

/** Pick the items and voters, then start. Unestimated items and suggested voters start ticked. */
export function PokerStartForm({
  setup,
  action,
}: {
  setup: PokerSetup;
  action: (prev: PokerActionState | undefined, formData: FormData) => Promise<PokerActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const allItems = setup.groups.flatMap((group) => group.items);
  const [itemCount, setItemCount] = useState(() => allItems.filter((item) => item.storyPoints === null).length);
  const [voterCount, setVoterCount] = useState(() => setup.people.filter((person) => person.suggested).length);

  if (setup.groups.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-6 text-center text-sm text-zinc-700">
        There are no open items in the backlog or open sprints to estimate.
      </p>
    );
  }

  const recount = () => {
    const data = new FormData(formRef.current ?? undefined);
    setItemCount(data.getAll('taskId').length);
    setVoterCount(data.getAll('participantId').length);
  };
  const setAll = (name: 'taskId' | 'participantId', checked: boolean) => {
    formRef.current
      ?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)
      .forEach((input) => (input.checked = checked));
    recount();
  };

  return (
    <form ref={formRef} action={formAction} onChange={recount} className="space-y-6">
      <Step number={1} title="Session name" hint="Optional. Defaults to “Estimation” and today’s date.">
        <input
          id="poker-name"
          name="name"
          maxLength={120}
          aria-label="Session name"
          placeholder="Estimation · today’s date"
          className="w-full max-w-md rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        />
      </Step>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <fieldset className="min-w-0">
          <legend className="sr-only">Items to estimate</legend>
          <Step
            number={2}
            title="Items to estimate"
            hint="Unestimated items are ticked. They're voted on in this order."
            aside={
              <span className="flex shrink-0 items-center gap-1">
                <span className={pill} aria-live="polite">
                  {itemCount} selected
                </span>
                <button type="button" className={linkButton} onClick={() => setAll('taskId', true)}>
                  All
                </button>
                <button type="button" className={linkButton} onClick={() => setAll('taskId', false)}>
                  None
                </button>
              </span>
            }
          >
            <div className="max-h-96 overflow-y-auto rounded-xl border border-zinc-200">
              {setup.groups.map((group) => (
                <div key={group.label}>
                  <p className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-zinc-50/95 px-3 py-1.5 text-xs font-semibold text-zinc-700 backdrop-blur">
                    {group.label}
                    <span className="font-normal text-zinc-500">{group.items.length}</span>
                  </p>
                  <ul className="divide-y divide-zinc-100">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-brand-50/40 has-[:checked]:bg-brand-50/60">
                          <input
                            type="checkbox"
                            name="taskId"
                            value={item.id}
                            defaultChecked={item.storyPoints === null}
                            className="h-4 w-4 accent-brand-700"
                          />
                          <TaskTypeIcon type={item.type} />
                          <span className="min-w-0 flex-1 truncate">
                            <span className="mr-2 text-zinc-600 tabular-nums">{item.taskCode}</span>
                            {item.title}
                          </span>
                          {item.storyPoints === null ? (
                            <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                              No estimate
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700">
                              {item.storyPoints} pts
                            </span>
                          )}
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Step>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="sr-only">Voters</legend>
          <Step
            number={3}
            title="Voters"
            hint="You vote too. Members and assignees are ticked."
            aside={
              <span className="flex shrink-0 items-center gap-1">
                <span className={pill} aria-live="polite">
                  {voterCount}
                </span>
                <button type="button" className={linkButton} onClick={() => setAll('participantId', true)}>
                  All
                </button>
              </span>
            }
          >
            <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">
              {setup.people.map((person) => (
                <li key={person.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-brand-50/40 has-[:checked]:bg-brand-50/60">
                    <input
                      type="checkbox"
                      name="participantId"
                      value={person.id}
                      defaultChecked={person.suggested}
                      className="h-4 w-4 accent-brand-700"
                    />
                    <Avatar userId={person.id} name={person.name} />
                    <span className="truncate">{person.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Step>
        </fieldset>
      </div>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-zinc-50 px-4 py-3 ring-1 ring-zinc-200">
        <p className="text-sm text-zinc-700">
          <span className="font-semibold text-zinc-900">{itemCount}</span> {itemCount === 1 ? 'item' : 'items'} ·{' '}
          <span className="font-semibold text-zinc-900">{voterCount}</span> {voterCount === 1 ? 'voter' : 'voters'}
        </p>
        <button
          type="submit"
          disabled={pending || itemCount === 0}
          className="rounded-lg bg-brand-700 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? 'Starting…' : 'Start session'}
        </button>
      </div>
    </form>
  );
}
