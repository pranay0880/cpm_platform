'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { canEditCreditRules } from '@/lib/auth/permissions';
import { getCreditSettings, saveCreditSettings } from '@/lib/services/credits';
import { CREDIT_RULES, MAX_RULE_POINTS, MAX_SLA_HOURS, type CreditRuleId } from '@/lib/credits/rules';

export interface CreditRulesState {
  error?: string;
  message?: string;
}

const points = z.coerce
  .number()
  .int('Use whole numbers.')
  .min(0, 'Points can’t be negative.')
  .max(MAX_RULE_POINTS, `Use at most ${MAX_RULE_POINTS} points.`);
const slaHours = z.coerce
  .number()
  .int('Use whole hours.')
  .min(1, 'The SLA is at least 1 hour.')
  .max(MAX_SLA_HOURS, `The SLA is at most ${MAX_SLA_HOURS} hours.`);

/** Saves the points per rule and the blocker SLA. Managers only. Applies to credits earned from now on. */
export async function saveCreditRules(
  _prev: CreditRulesState | undefined,
  formData: FormData,
): Promise<CreditRulesState> {
  const user = await requireUser();
  if (!canEditCreditRules(user)) {
    return { error: 'Only a Manager can change credit points.' };
  }
  try {
    const current = await getCreditSettings();
    const values = { ...current.values };
    for (const rule of CREDIT_RULES) {
      const raw = formData.get(`points.${rule.id}`);
      if (raw === null) {
        continue;
      }
      const parsed = points.safeParse(raw);
      if (!parsed.success) {
        return { error: `${rule.label}: ${parsed.error.issues[0]?.message}` };
      }
      values[rule.id as CreditRuleId] = parsed.data;
    }
    const sla = slaHours.safeParse(formData.get('blockerSlaHours') ?? current.blockerSlaHours);
    if (!sla.success) {
      return { error: sla.error.issues[0]?.message };
    }
    await saveCreditSettings({ actorId: user.id, values, blockerSlaHours: sla.data });
  } catch (cause) {
    console.error('saveCreditRules failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }
  refresh();
  return { message: 'Saved. New values apply to credits earned from now on.' };
}
