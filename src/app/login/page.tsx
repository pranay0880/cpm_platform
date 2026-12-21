import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { Logo, LogoMark } from '@/components/layout/logo';
import { devSignInAs } from '@/lib/auth/session';
import { listActivePeople } from '@/lib/authx/directory';
import { ACCESS_LEVEL_LABELS } from '@/lib/auth/roles';

export const metadata: Metadata = {
  title: 'Sign in',
};

/** What Cadence does, shown beside the sign-in card. Only features the app really has. */
const FEATURES: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: 'Boards and sprints',
    text: 'Plan sprints, move work across the board and keep the backlog in order.',
    icon: <path d="M3 3.5h3.5v9H3zM8.5 3.5H13v5H8.5z" />,
  },
  {
    title: 'Approvals and releases',
    text: 'Review finished work, then ship it in releases with a target date.',
    icon: <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />,
  },
  {
    title: 'Reports and credits',
    text: 'Burndown, progress and credit points for work delivered on time.',
    icon: <path d="M3 12.5h10M4.5 10V7M8 10V4.5M11.5 10V6" />,
  },
];

function FeatureIcon({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

/**
 * Sign-in is through AuthX only (src/app/login/authx/route.ts). AuthX only says who the person is; what they
 * may do comes from our own database (PMP.users, src/lib/authx/directory.ts).
 * AuthX always sends people back to /login?token=…, so a token is handed straight on to the AuthX route.
 */
async function SignInCard({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : null;
  if (token) {
    redirect(`/login/authx?${new URLSearchParams({ token })}`);
  }
  const signedOut = params.signed_out !== undefined;
  const devDefault = devSignInAs();
  if (params.error === 'no_access' || params.error === 'sign_in_failed') {
    return <RefusedCard reason={params.error} />;
  }
  return (
    <div className="card w-full max-w-md p-8 sm:p-10">
      <div className="lg:hidden">
        <Logo />
      </div>
      {signedOut && (
        <p
          role="status"
          className="mb-6 flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900 ring-1 ring-green-200 lg:mb-0"
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
          </svg>
          You’ve signed out of Cadence
        </p>
      )}
      <h1 className="mt-6 text-2xl font-semibold text-zinc-900">{signedOut ? 'See you soon' : 'Welcome to Cadence'}</h1>
      <p className="mt-2 text-sm text-zinc-600">
        {signedOut
          ? 'You may still be signed in to AuthX, so signing in again is one click.'
          : 'Sign in with your AAPMOR account to see your work, boards and sprints.'}
      </p>

      {devDefault && <DevSignIn defaultId={devDefault} />}

      {/* A plain link, not next/link: it leaves the app for AuthX. */}
      <a
        href={devDefault ? '/login/authx?authx=1' : '/login/authx'}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgb(91_76_224/0.6)] hover:bg-brand-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
      >
        {devDefault ? 'Use AuthX instead' : signedOut ? 'Sign in again' : 'Continue with AuthX'}
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" />
        </svg>
      </a>

      <ol className="mt-8 space-y-3 border-t border-zinc-100 pt-6 text-sm text-zinc-700">
        {[
          'You sign in on AuthX, AAPMOR’s company sign-in.',
          'AuthX sends you straight back here.',
          'Cadence opens with your role and projects.',
        ].map((step, index) => (
          <li key={step} className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-800">
              {index + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>

      <p className="mt-6 rounded-lg bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600">
        No access yet? Your Cadence admin gives access and sets your role (Manager, Scrum Master, Team Lead or
        Employee).
      </p>
    </div>
  );
}

const REFUSED = {
  no_access: {
    title: 'You don’t have access yet',
    text: 'Your AuthX sign-in worked, but Cadence doesn’t have an active account for you. Access is given by a Cadence admin, who also sets your role.',
    tone: 'bg-amber-50 text-amber-700 ring-amber-200',
    icon: (
      <>
        <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
        <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
      </>
    ),
  },
  sign_in_failed: {
    title: 'We couldn’t finish signing you in',
    text: 'The sign-in link from AuthX had expired or was already used. This usually happens after going back or refreshing; signing in again fixes it.',
    tone: 'bg-red-50 text-red-700 ring-red-200',
    icon: (
      <>
        <circle cx="8" cy="8" r="5.5" />
        <path d="M8 5v3.5M8 11h.01" />
      </>
    ),
  },
} as const;

/** Shown when AuthX sign-in worked but Cadence refused it: no access, or an expired / reused token. */
function RefusedCard({ reason }: { reason: keyof typeof REFUSED }) {
  const copy = REFUSED[reason];
  return (
    <div className="card w-full max-w-md p-8 sm:p-10">
      <div className="lg:hidden">
        <Logo />
      </div>
      <span
        aria-hidden="true"
        className={`mt-6 flex h-12 w-12 items-center justify-center rounded-2xl ring-1 lg:mt-0 ${copy.tone}`}
      >
        <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          {copy.icon}
        </svg>
      </span>
      <h1 className="mt-5 text-2xl font-semibold text-zinc-900">{copy.title}</h1>
      <p className="mt-2 text-sm text-zinc-600">{copy.text}</p>

      {reason === 'no_access' && (
        <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
          <p className="text-sm font-semibold text-zinc-900">What to do</p>
          <ol className="mt-2 space-y-2 text-sm text-zinc-700">
            {[
              'Ask your manager or a Cadence admin to add you.',
              'They choose your role: Manager, Scrum Master, Team Lead or Employee.',
              'Once it’s done, sign in again. No new password is needed.',
            ].map((step, index) => (
              <li key={step} className="flex items-start gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-800">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Plain links, not next/link: /login/authx leaves the app for AuthX. */}
      <a
        href="/login/authx"
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgb(91_76_224/0.6)] hover:bg-brand-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
      >
        Sign in again
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" />
        </svg>
      </a>
      <a
        href="/login"
        className="mt-2 flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        Back to the sign-in page
      </a>
      {reason === 'no_access' && (
        <p className="mt-4 text-center text-xs text-zinc-500">
          Signed in with the wrong AuthX account? Sign out of AuthX first, then sign in again.
        </p>
      )}
    </div>
  );
}

export default function LoginPage(props: PageProps<'/login'>) {
  return (
    <main className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section
        aria-label="About Cadence"
        className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-violet-500 px-12 py-12 text-white lg:flex lg:flex-col lg:justify-between"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgb(255_255_255/0.22),transparent_45%)]"
        />
        <div aria-hidden="true" className="absolute -right-24 -bottom-24 opacity-15">
          <LogoMark size={420} />
        </div>
        <div className="relative flex items-center gap-3">
          <span className="rounded-full bg-white/90 p-0.5">
            <LogoMark size={40} />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-extrabold">Cadence</span>
            <span className="block text-xs text-white/80">by AAPMOR</span>
          </span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl leading-tight font-semibold">Keep every project moving at a steady beat.</h2>
          <p className="mt-3 text-white/85">
            AAPMOR’s home for projects, sprints and the work in between, from the first ticket to the release.
          </p>
          <ul className="mt-8 space-y-5">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="flex gap-4">
                <FeatureIcon>{feature.icon}</FeatureIcon>
                <div>
                  <p className="font-semibold">{feature.title}</p>
                  <p className="text-sm text-white/80">{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/70">For AAPMOR employees only</p>
      </section>

      <div className="flex items-center justify-center px-4 py-12">
        <Suspense fallback={null}>
          <SignInCard {...props} />
        </Suspense>
      </div>
    </main>
  );
}

/** Local development only (DEV_SIGN_IN_AS): sign in as anyone with access, without AuthX. */
async function DevSignIn({ defaultId }: { defaultId: string }) {
  const people = await listActivePeople();
  return (
    <form action="/login/authx" method="get" className="mt-6 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-4">
      <p className="text-xs font-semibold text-amber-900">Local development · no AuthX</p>
      <label htmlFor="dev-as" className="mt-2 block text-sm font-medium text-zinc-800">
        Sign in as
      </label>
      <div className="mt-1.5 flex gap-2">
        <select
          id="dev-as"
          name="as"
          defaultValue={defaultId}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name} · {person.id}
              {person.level ? ` · ${ACCESS_LEVEL_LABELS[person.level]}` : ''}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
        >
          Sign in
        </button>
      </div>
    </form>
  );
}
