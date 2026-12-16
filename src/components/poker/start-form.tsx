'use client';

import { useActionState } from 'react';
import type { PokerActionState } from '@/app/(app)/projects/[code]/poker/actions';
import type { PokerSetup } from '@/lib/services/poker';
import { TaskTypeIcon } from '@/components/tasks/task-icons';

/** Pick the items and voters, then start. Unestimated items and suggested voters start ticked. */
export function PokerStartForm({
  setup,
  action,
}: {
  setup: PokerSetup;
  action: (prev: PokerActionState | undefined, formData: FormData) => Promise<PokerActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);

  if (setup.groups.length === 0) {
    return <p className="text-sm text-zinc-700">There are no open items in the backlog or open sprints to estimate.</p>;
  }

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <label htmlFor="poker-name" className="block text-sm font-medium text-zinc-900">
          Session name <span className="font-normal text-zinc-600">(optional)</span>
        </label>
        <input
          id="poker-name"
          name="name"
          maxLength={120}
          placeholder="Estimation · today’s date"
          className="mt-1 w-full max-w-md rounded-md border border-zinc-300 px-3 py-1.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium text-zinc-900">Items to estimate</legend>
          <p className="text-xs text-zinc-600">Unestimated items are ticked. They are voted on in this order.</p>
          <div className="mt-2 max-h-96 overflow-y-auto rounded-md border border-zinc-200">
            {setup.groups.map((group) => (
              <div key={group.label}>
                <p className="sticky top-0 border-b border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700">
                  {group.label}
                </p>
                <ul className="divide-y divide-zinc-100">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-zinc-50">
                        <input
                          type="checkbox"
                          name="taskId"
                          value={item.id}
                          defaultChecked={item.storyPoints === null}
                          className="h-4 w-4 accent-brand-700"
                        />
                        <TaskTypeIcon type={item.type} />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="mr-2 text-zinc-700">{item.taskCode}</span>
                          {item.title}
                        </span>
                        <span className="shrink-0 text-xs text-zinc-600">
                          {item.storyPoints === null ? 'No estimate' : `${item.storyPoints} pts`}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset className="min-w-0">
          <legend className="text-sm font-medium text-zinc-900">Voters</legend>
          <p className="text-xs text-zinc-600">You vote too. Project members and assignees are ticked.</p>
          <ul className="mt-2 max-h-96 divide-y divide-zinc-100 overflow-y-auto rounded-md border border-zinc-200">
            {setup.people.map((person) => (
              <li key={person.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-zinc-50">
                  <input
                    type="checkbox"
                    name="participantId"
                    value={person.id}
                    defaultChecked={person.suggested}
                    className="h-4 w-4 accent-brand-700"
                  />
                  <span className="truncate">{person.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      </div>

      {state?.error && (
        <p role="alert" className="text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
      >
        {pending ? 'Starting…' : 'Start session'}
      </button>
    </form>
  );
}
