'use server';

import { redirect } from 'next/navigation';
import { deleteCurrentSession } from '@/lib/auth/session';

export async function logout(): Promise<void> {
  await deleteCurrentSession();
  redirect('/login?signed_out=1');
}
