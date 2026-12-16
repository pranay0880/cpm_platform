'use client';

import { useActionState, useState } from 'react';
import type { TeamsActionState } from '@/app/(app)/projects/[code]/settings/actions';
import { TEAMS_EVENTS, type TeamsEventKey } from '@/lib/teams/events';

type FormAction = (prev: TeamsActionState | undefined, formData: FormData) => Promise<TeamsActionState>;
type ButtonAction = (prev: TeamsActionState | undefined) => Promise<TeamsActionState>;

const BUTTON =
  'rounded-md px-4 py-2 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70';

function Result({ state }: { state: TeamsActionState | undefined }) {
  if (state?.error) {
    return (
      <p role="alert" className="text-sm text-red-800">
        {state.error}
      </p>
    );
  }
  if (state?.message) {
    return (
      <p role="status" className="text-sm text-green-800">
        {state.message}
      </p>
    );
  }
  return null;
}

/** Connect a channel (paste the Workflows webhook URL), choose what to post, test and disconnect. */
export function TeamsChannelForm({
  connected,
  enabled,
  events,
  includeSubtasks,
  secretConfigured,
  saveAction,
  testAction,
  disconnectAction,
}: {
  connected: boolean;
  enabled: boolean;
  events: TeamsEventKey[];
  includeSubtasks: boolean;
  secretConfigured: boolean;
  saveAction: FormAction;
  testAction: ButtonAction;
  disconnectAction: ButtonAction;
}) {
  const [saved, save, saving] = useActionState(saveAction, undefined);
  const [tested, test, testing] = useActionState(testAction, undefined);
  const [removed, remove, removing] = useActionState(disconnectAction, undefined);
  const [confirming, setConfirming] = useState(false);

  if (!secretConfigured) {
    return (
      <p className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-950">
        Teams posting isn’t set up on the server yet. An administrator needs to add the{' '}
        <code className="font-mono">TEAMS_WEBHOOK_SECRET</code> environment variable (see docs/deployment.md), then this
        form appears.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <form action={save} className="space-y-5">
        <input type="hidden" name="connected" value={String(connected)} />
        <div>
          <label htmlFor="teams-webhook" className="block text-sm font-medium text-zinc-900">
            Webhook URL{' '}
            {connected && <span className="font-normal text-zinc-600">(leave empty to keep the saved one)</span>}
          </label>
          <input
            id="teams-webhook"
            name="webhook"
            type="password"
            autoComplete="off"
            spellCheck={false}
            required={!connected}
            maxLength={2048}
            placeholder={connected ? '•••••••• saved' : 'https://…powerplatform.com/…'}
            className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-1.5 font-mono text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          />
          <p className="mt-1 text-xs text-zinc-600">From the channel’s “Send webhook alerts to a channel” workflow.</p>
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-zinc-900">Post to the channel when</legend>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {TEAMS_EVENTS.map((event) => (
              <li key={event.key}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="event"
                    value={event.key}
                    defaultChecked={events.includes(event.key)}
                    className="mt-0.5 h-4 w-4 accent-brand-700"
                  />
                  <span>
                    <span className="text-zinc-900">{event.label}</span>
                    <span className="block text-xs text-zinc-600">{event.hint}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <div className="space-y-2">
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="includeSubtasks"
              defaultChecked={includeSubtasks}
              className="mt-0.5 h-4 w-4 accent-brand-700"
            />
            <span>
              <span className="text-zinc-900">Include sub-tasks</span>
              <span className="block text-xs text-zinc-600">Off keeps the channel to the main tickets.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={enabled}
              className="mt-0.5 h-4 w-4 accent-brand-700"
            />
            <span>
              <span className="text-zinc-900">Posting on</span>
              <span className="block text-xs text-zinc-600">Untick to pause posting without losing the settings.</span>
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className={`${BUTTON} bg-brand-700 text-white hover:bg-brand-800`}>
            {saving ? 'Saving…' : connected ? 'Save changes' : 'Connect channel'}
          </button>
          <Result state={saved} />
        </div>
      </form>

      {connected && (
        <div className="flex flex-wrap items-center gap-3 border-t border-zinc-200 pt-5">
          <form action={test}>
            <button
              type="submit"
              disabled={testing}
              className={`${BUTTON} border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50`}
            >
              {testing ? 'Sending…' : 'Send test message'}
            </button>
          </form>
          {confirming ? (
            <form action={remove} className="flex items-center gap-2">
              <span className="text-sm text-zinc-800">Stop posting to this channel?</span>
              <button type="submit" disabled={removing} className={`${BUTTON} bg-red-700 text-white hover:bg-red-800`}>
                {removing ? 'Disconnecting…' : 'Disconnect'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className={`${BUTTON} border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50`}
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={`${BUTTON} border border-red-300 bg-white text-red-800 hover:bg-red-50`}
            >
              Disconnect…
            </button>
          )}
          <Result state={tested ?? removed} />
        </div>
      )}
    </div>
  );
}
