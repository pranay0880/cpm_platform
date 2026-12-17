'use client';

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { completeSprint, startSprint, type SprintActionState } from '@/app/(app)/projects/[code]/sprints/actions';
import { DEFAULT_SPRINT_DAYS } from '@/lib/sprints/review';

const BUTTON =
  'rounded-full bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600';
const SECONDARY =
  'rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';
const PRIMARY =
  'rounded-lg bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-600';
const FIELD =
  'mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-200';

/** yyyy-mm-dd for <input type="date">, in the browser's local calendar. */
function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + days);
  return isoDay(date);
}

/** A modal <dialog> with a title, a body and Cancel; closes itself when the action succeeds. */
function SprintDialog({
  label,
  title,
  disabled,
  disabledReason,
  onOpen,
  state,
  children,
}: {
  label: string;
  title: string;
  disabled?: boolean;
  disabledReason?: string;
  onOpen?: () => void;
  state: SprintActionState | undefined;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reasonId = useId();

  useEffect(() => {
    if (state?.ok) {
      dialog.current?.close();
    }
  }, [state]);

  return (
    <>
      <button
        type="button"
        className={BUTTON}
        disabled={disabled}
        aria-describedby={disabledReason ? reasonId : undefined}
        title={disabledReason}
        onClick={() => {
          onOpen?.();
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      {disabledReason && (
        <span id={reasonId} className="sr-only">
          {disabledReason}
        </span>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-full max-w-md rounded-2xl p-0 shadow-pop backdrop:bg-zinc-900/40"
      >
        <div className="px-6 pt-5">
          <h2 id={titleId} className="text-lg font-semibold text-zinc-900">
            {title}
          </h2>
        </div>
        {children}
      </dialog>
    </>
  );
}

/** Closes the dialog it sits in, without submitting. */
function CancelButton() {
  return (
    <button type="button" onClick={(event) => event.currentTarget.closest('dialog')?.close()} className={SECONDARY}>
      Cancel
    </button>
  );
}

function ErrorText({ state }: { state: SprintActionState | undefined }) {
  return state?.error ? (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {state.error}
    </p>
  ) : null;
}

/** "Start sprint" for a planned sprint: confirm dates and goal. */
export function StartSprintButton({
  projectCode,
  sprintId,
  sprintName,
  itemCount,
  points,
  startDate,
  endDate,
  goal,
  blockedBy,
}: {
  projectCode: string;
  sprintId: string;
  sprintName: string;
  itemCount: number;
  points: number;
  /** yyyy-mm-dd, if the sprint already has dates. */
  startDate: string | null;
  endDate: string | null;
  goal: string;
  /** Name of the project's active sprint, which must be completed first. */
  blockedBy: string | null;
}) {
  const [state, action, pending] = useActionState(startSprint.bind(null, projectCode, sprintId), undefined);
  const [dates, setDates] = useState({ start: '', end: '' });
  const ids = { start: useId(), end: useId(), goal: useId() };

  return (
    <SprintDialog
      label="Start sprint"
      title={`Start ${sprintName}`}
      state={state}
      disabled={Boolean(blockedBy)}
      disabledReason={blockedBy ? `Complete ${blockedBy} before starting another sprint.` : undefined}
      onOpen={() => {
        const start = startDate ?? isoDay(new Date());
        const end = endDate && endDate > start ? endDate : addDays(start, DEFAULT_SPRINT_DAYS);
        setDates({ start, end });
      }}
    >
      <form action={action} className="space-y-4 px-6 pt-3 pb-5">
        <p className="text-sm text-zinc-700">
          {itemCount} {itemCount === 1 ? 'item' : 'items'}, {points} story points will be committed.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={ids.start} className="text-sm font-medium text-zinc-800">
              Start date
            </label>
            <input
              id={ids.start}
              name="startDate"
              type="date"
              required
              value={dates.start}
              onChange={(event) => setDates({ ...dates, start: event.target.value })}
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor={ids.end} className="text-sm font-medium text-zinc-800">
              End date
            </label>
            <input
              id={ids.end}
              name="endDate"
              type="date"
              required
              min={dates.start}
              value={dates.end}
              onChange={(event) => setDates({ ...dates, end: event.target.value })}
              className={FIELD}
            />
          </div>
        </div>
        <div>
          <label htmlFor={ids.goal} className="text-sm font-medium text-zinc-800">
            Sprint goal <span className="font-normal text-zinc-600">(optional)</span>
          </label>
          <textarea id={ids.goal} name="goal" rows={3} defaultValue={goal} maxLength={1000} className={FIELD} />
        </div>
        <ErrorText state={state} />
        <div className="flex justify-end gap-2">
          <CancelButton />
          <button type="submit" disabled={pending} className={PRIMARY}>
            {pending ? 'Starting…' : 'Start sprint'}
          </button>
        </div>
      </form>
    </SprintDialog>
  );
}

/** "Complete sprint" for the active sprint: choose where unfinished work goes. */
export function CompleteSprintButton({
  projectCode,
  sprintId,
  sprintName,
  goal,
  doneCount,
  openCount,
  reviewCodes,
  targets,
  nextSprintName,
}: {
  projectCode: string;
  sprintId: string;
  sprintName: string;
  /** The sprint goal, or '' when it has none. */
  goal: string;
  doneCount: number;
  openCount: number;
  /** Items in review: the sprint can't be completed until these move on. */
  reviewCodes: string[];
  /** Planned sprints unfinished work can move to. */
  targets: { id: string; name: string }[];
  /** Name the automatically created next sprint gets, e.g. "R1 Sprint 2". */
  nextSprintName: string | null;
}) {
  const [state, action, pending] = useActionState(completeSprint.bind(null, projectCode, sprintId), undefined);
  const targetId = useId();
  const createId = useId();
  const goalId = useId();
  const retroId = useId();
  const blocked = reviewCodes.length > 0;
  // With no planned sprint to move into, creating the next one is the likely choice.
  const [createNext, setCreateNext] = useState(targets.length === 0 && nextSprintName !== null);

  return (
    <SprintDialog label="Complete sprint" title={`Complete ${sprintName}`} state={state}>
      <form action={action} className="space-y-4 px-6 pt-3 pb-5">
        <ul className="space-y-1 text-sm text-zinc-800">
          <li>
            <span className="font-semibold">{doneCount}</span> done {doneCount === 1 ? 'item stays' : 'items stay'} in
            this sprint.
          </li>
          <li>
            <span className="font-semibold">{openCount}</span> unfinished {openCount === 1 ? 'item' : 'items'}
            {openCount > 0 ? ' will move.' : '.'}
          </li>
        </ul>
        <fieldset className="space-y-2 rounded-lg border border-zinc-200 px-3 py-2">
          <legend className="px-1 text-xs font-semibold text-zinc-700">For the team’s credit points</legend>
          {goal.trim() ? (
            <div className="flex items-start gap-2">
              <input
                id={goalId}
                type="checkbox"
                name="goalAchieved"
                className="mt-0.5 size-4 rounded border-zinc-300 text-brand-700 focus:ring-brand-700"
              />
              <label htmlFor={goalId} className="text-sm text-zinc-800">
                Sprint goal achieved
                <span className="block text-xs text-zinc-600">“{goal}”</span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-zinc-600">This sprint had no goal, so “goal achieved” can’t be earned.</p>
          )}
          <div className="flex items-start gap-2">
            <input
              id={retroId}
              type="checkbox"
              name="retroDone"
              className="mt-0.5 size-4 rounded border-zinc-300 text-brand-700 focus:ring-brand-700"
            />
            <label htmlFor={retroId} className="text-sm text-zinc-800">
              Sprint retrospective completed
            </label>
          </div>
        </fieldset>
        {nextSprintName && (
          <div className="flex items-start gap-2">
            <input
              id={createId}
              type="checkbox"
              name="createNext"
              checked={createNext}
              onChange={(event) => setCreateNext(event.currentTarget.checked)}
              className="mt-0.5 size-4 rounded border-zinc-300 text-brand-700 focus:ring-brand-700"
            />
            <label htmlFor={createId} className="text-sm text-zinc-800">
              Create the next sprint: <span className="font-semibold">{nextSprintName}</span>
              <span className="block text-xs text-zinc-600">
                Planned, same length as this one, starting today. You confirm its dates when you start it.
              </span>
            </label>
          </div>
        )}
        {blocked ? (
          <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span className="font-semibold">In review:</span> {reviewCodes.join(', ')}. Work in review can’t move to
            another sprint. Move {reviewCodes.length === 1 ? 'it' : 'them'} to Done, or back to In Progress, then
            complete the sprint.
          </p>
        ) : (
          openCount > 0 && (
            <div>
              <label htmlFor={targetId} className="text-sm font-medium text-zinc-800">
                Move unfinished work to
              </label>
              <select
                // Re-mount when the checkbox changes, so the new sprint becomes (or stops being) the default.
                key={String(createNext)}
                id={targetId}
                name="target"
                defaultValue={createNext ? 'new' : (targets[0]?.id ?? 'backlog')}
                className={FIELD}
              >
                {createNext && nextSprintName && <option value="new">{nextSprintName} (new)</option>}
                {targets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.name}
                  </option>
                ))}
                <option value="backlog">Backlog</option>
              </select>
            </div>
          )
        )}
        <ErrorText state={state} />
        <div className="flex justify-end gap-2">
          <CancelButton />
          <button type="submit" disabled={pending || blocked} className={PRIMARY}>
            {pending ? 'Completing…' : 'Complete sprint'}
          </button>
        </div>
      </form>
    </SprintDialog>
  );
}
