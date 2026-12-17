'use client';

import { useActionState } from 'react';
import type { CreditRulesState } from '@/app/(app)/credits/actions';
import { MAX_RULE_POINTS, MAX_SLA_HOURS, SCOPE_LABELS, type CreditScope } from '@/lib/credits/rules';

type FormAction = (prev: CreditRulesState | undefined, formData: FormData) => Promise<CreditRulesState>;

export interface EditableRule {
  id: string;
  label: string;
  when: string;
  scope: CreditScope;
  points: number;
  perStoryPoint: boolean;
  inactiveReason: string | null;
}

const INPUT =
  'w-20 rounded-md border border-zinc-300 px-2 py-1 text-right text-sm text-zinc-900 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600';

/** Managers set the points for each rule and the blocker SLA. */
export function CreditRulesForm({
  rules,
  blockerSlaHours,
  action,
}: {
  rules: EditableRule[];
  blockerSlaHours: number;
  action: FormAction;
}) {
  const [state, save, saving] = useActionState(action, undefined);
  return (
    <form action={save} className="mt-3 space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <caption className="sr-only">Credit point rules (editable)</caption>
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
            {rules.map((rule) => (
              <tr key={rule.id} className="border-b border-zinc-100 align-top">
                <td className="py-2 pr-4">
                  <label htmlFor={`rule-${rule.id}`} className="font-medium text-zinc-900">
                    {rule.label}
                  </label>
                  <p className="text-xs text-zinc-600">{rule.inactiveReason ?? rule.when}</p>
                </td>
                <td className="py-2 pr-4 text-zinc-800">{SCOPE_LABELS[rule.scope]}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  <input
                    id={`rule-${rule.id}`}
                    name={`points.${rule.id}`}
                    type="number"
                    min={0}
                    max={MAX_RULE_POINTS}
                    step={1}
                    defaultValue={rule.points}
                    className={INPUT}
                  />
                  {rule.perStoryPoint && <span className="ml-1 text-xs text-zinc-600">per point</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="blocker-sla" className="text-sm font-medium text-zinc-900">
          Blocker SLA
        </label>
        <input
          id="blocker-sla"
          name="blockerSlaHours"
          type="number"
          min={1}
          max={MAX_SLA_HOURS}
          step={1}
          defaultValue={blockerSlaHours}
          className={INPUT}
        />
        <span className="text-sm text-zinc-700">hours to resolve a blocker for credit</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {saving ? 'Saving…' : 'Save credit points'}
        </button>
        {state?.error ? (
          <p role="alert" className="text-sm text-red-800">
            {state.error}
          </p>
        ) : state?.message ? (
          <p role="status" className="text-sm text-green-800">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
