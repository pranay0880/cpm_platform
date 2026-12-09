import type { Metadata } from 'next';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { loginMode } from '@/lib/auth/login-mode';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: 'Sign in',
};

/** AuthX mode: hand over to the AuthX route, keeping ?token / ?signed_out (AuthX always returns to /login). */
async function AuthxForward({ searchParams }: PageProps<'/login'>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') query.set(key, value);
  }
  const suffix = query.size ? `?${query}` : '';
  redirect(`/login/authx${suffix}`);
  return null;
}

export default function LoginPage(props: PageProps<'/login'>) {
  if (loginMode() === 'authx') {
    return (
      <Suspense fallback={null}>
        <AuthxForward {...props} />
      </Suspense>
    );
  }
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-100 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-800">AAPMOR</p>
        <h1 className="mt-1 text-2xl font-semibold text-zinc-900">Sign in to Project Hub</h1>
        <p className="mt-2 text-sm text-zinc-600">Enter your AAPMOR work email.</p>
        <div className="mt-6">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
