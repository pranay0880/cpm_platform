/**
 * The Cadence mark: a round badge where the C (Cadence) orbits the A (AAPMOR), with a gold dot keeping the beat.
 * Same drawing as src/app/icon.svg, the browser tab icon; keep the two in step.
 */
export function LogoMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id="cadence-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7565f2" />
          <stop offset="1" stopColor="#3a2d9e" />
        </linearGradient>
      </defs>
      <circle cx="18" cy="18" r="18" fill="url(#cadence-mark)" />
      <path d="M27 10.5a12 12 0 1 0 0 15" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="27" cy="10.5" r="2" fill="#fac775" />
      <path d="M13.5 24 18 12 22.5 24" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.3 19.6h5.4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Mark plus the name, as in the sidebar and on the sign-in page. */
export function Logo({ size = 36, subtitle = true }: { size?: number; subtitle?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark size={size} />
      <span className="truncate text-[15px] leading-tight font-extrabold text-zinc-900">
        Cadence
        {subtitle && <span className="block text-xs font-medium text-zinc-500">by AAPMOR</span>}
      </span>
    </span>
  );
}
