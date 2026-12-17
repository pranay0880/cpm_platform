'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { addLeave, removeLeave } from '@/lib/services/leave';
import { LEAVE_TYPES, MAX_LEAVE_NOTE } from '@/lib/leave/rules';
import { dueDateValue } from '@/lib/tasks/due-date';

export interface LeaveActionState {
  error?: string;
  message?: string;
}

const requiredDay = dueDateValue.refine((value): value is Date => value !== null, 'Enter a date.');

const leaveInput = z.object({
  personId: z.string().trim().min(1, 'Choose who is on leave.').max(64),
  start: requiredDay,
  end: requiredDay,
  type: z.enum(LEAVE_TYPES, { message: 'Choose a type of leave.' }),
  note: z
    .string()
    .trim()
    .max(MAX_LEAVE_NOTE, `Keep the note under ${MAX_LEAVE_NOTE} characters.`)
    .transform((value) => value || null),
});

/** Adds leave for anyone. Informational: no approval. */
export async function addLeaveAction(
  _prev: LeaveActionState | undefined,
  formData: FormData,
): Promise<LeaveActionState> {
  const user = await requireUser();
  const parsed = leaveInput.safeParse({
    personId: formData.get('personId') ?? '',
    start: formData.get('start') ?? '',
    end: formData.get('end') || formData.get('start') || '',
    type: formData.get('type') ?? '',
    note: formData.get('note') ?? '',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the form and try again.' };
  }
  try {
    const result = await addLeave({
      actorId: user.id,
      ...parsed.data,
      start: parsed.data.start!,
      end: parsed.data.end!,
    });
    if (result.error) {
      return { error: result.error };
    }
  } catch (cause) {
    console.error('addLeave failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }
  refresh();
  return { message: 'Leave added.' };
}

/** Removes a leave entry: the person on leave, whoever added it, or a Manager. */
export async function removeLeaveAction(id: string): Promise<LeaveActionState> {
  const user = await requireUser();
  try {
    const outcome = await removeLeave(id, { id: user.id, isManager: user.role === 'manager' });
    if (outcome === 'forbidden') {
      return { error: 'Only the person on leave, whoever added it, or a Manager can remove it.' };
    }
    if (outcome === 'not_found') {
      return { error: 'That leave was already removed.' };
    }
  } catch (cause) {
    console.error('removeLeave failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }
  refresh();
  return { message: 'Leave removed.' };
}
