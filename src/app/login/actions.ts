'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createSession } from '@/lib/auth/session';
import { emailLoginAllowed, loginMode } from '@/lib/auth/login-mode';
import { findActiveAppUserByEmail } from '@/lib/authx/directory';

export interface LoginState {
  error?: string;
  email?: string;
}

const emailSchema = z.email('Enter a valid email address.').max(254);

/** Email-only sign-in (no password). Refused in AuthX mode, and in production unless explicitly allowed. */
export async function login(_prev: LoginState | undefined, formData: FormData): Promise<LoginState> {
  const raw = String(formData.get('email') ?? '').trim();
  if (loginMode() !== 'email' || !emailLoginAllowed()) {
    return { error: 'Email sign-in is turned off on this server.', email: raw };
  }
  const parsed = emailSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Enter a valid email address.', email: raw };
  }
  const person = await findActiveAppUserByEmail(parsed.data);
  if (!person) {
    return { error: 'No active Project Hub user has that email.', email: raw };
  }
  await createSession(person.id);
  redirect('/');
}
