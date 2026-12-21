'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/dal';
import { ACCESS_LEVELS } from '@/lib/auth/roles';
import { setAccess } from '@/lib/services/access';

export interface AccessActionResult {
  error?: string;
  message?: string;
}

const input = z.object({
  empId: z.string().trim().min(1).max(64),
  // '' removes access.
  level: z.union([z.enum(ACCESS_LEVELS), z.literal('')]),
});

/** Gives, changes or removes one person's Cadence access. Admins and Managers (checked in setAccess). */
export async function changeAccess(empId: string, level: string): Promise<AccessActionResult> {
  const user = await requireUser();
  const parsed = input.safeParse({ empId, level });
  if (!parsed.success) {
    return { error: 'That change isn’t valid.' };
  }
  const result = await setAccess(user, parsed.data.empId, parsed.data.level || null);
  if (!result.ok) {
    return { error: result.error };
  }
  refresh();
  return { message: result.changed ? 'Saved.' : 'No change.' };
}
