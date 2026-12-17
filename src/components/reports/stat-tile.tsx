import type { ReactNode } from 'react';
import Link from 'next/link';
import type { SprintHealthResult, SprintHealthStatus } from '@/lib/sprints/health';

/** Soft tints for a tile's icon chip. Decoration only: values and labels always stay in the text inks. */
const TONES = {
  neutral: 'bg-white text-zinc-700',
  brand: 'bg-white text-brand-700',
  sky: 'bg-white text-sky-700',
  amber: 'bg-white text-amber-700',
} as const;

/** Each tile's surface: a light wash of its colour fading to white, with a matching edge. */
const SURFACES = {
  neutral: 'border-zinc-200 bg-gradient-to-br from-zinc-100 to-white',
  brand: 'border-brand-100 bg-gradient-to-br from-brand-50 to-white',
  sky: 'border-sky-100 bg-gradient-to-br from-sky-50 to-white',
  amber: 'border-amber-100 bg-gradient-to-br from-amber-50 to-white',
} as const;
export type StatTone = keyof typeof TONES;

/** The share bar's fill, matching the icon chip. */
const SHARE_FILL: Record<StatTone, string> = {
  neutral: 'bg-zinc-400',
  brand: 'bg-brand-600',
  sky: 'bg-sky-600',
  amber: 'bg-amber-500',
};

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** Small line icons for KPI tiles (16 × 16). */
export const STAT_ICONS = {
  flag: <path d="M4 14V2.5h7.5L10 5.5l1.5 3H4" {...stroke} />,
  check: (
    <>
      <circle cx="8" cy="8" r="5.8" {...stroke} />
      <path d="M5.5 8.2 7.2 10 10.6 6.2" {...stroke} />
    </>
  ),
  hourglass: (
    <path
      d="M4.5 2.5h7M4.5 13.5h7M5.5 2.5c0 3 5 3.5 5 5.5s-5 2.5-5 5.5M10.5 2.5c0 3-5 3.5-5 5.5s5 2.5 5 5.5"
      {...stroke}
    />
  ),
  plus: (
    <>
      <circle cx="8" cy="8" r="5.8" {...stroke} />
      <path d="M8 5.5v5M5.5 8h5" {...stroke} />
    </>
  ),
  list: <path d="M5.5 4.5h7M5.5 8h7M5.5 11.5h7M3 4.5h.01M3 8h.01M3 11.5h.01" {...stroke} />,
  play: (
    <>
      <circle cx="8" cy="8" r="5.8" {...stroke} />
      <path d="M7 5.8v4.4L10.2 8z" {...stroke} />
    </>
  ),
  trend: <path d="M2.5 11.5 6 8l2.5 2.5 5-5M10 5.5h3.5V9" {...stroke} />,
  bubble: <path d="M3 3.5h10v7H7.5L4.5 13v-2.5H3z" {...stroke} />,
} satisfies Record<string, ReactNode>;

/**
 * One KPI: an icon chip, a sentence-case label, the value (large, proportional figures) with its unit, and an
 * optional hint underneath. Lay several out in a `<dl>` grid.
 */
export function StatTile({
  label,
  value,
  unit,
  hint,
  icon,
  tone = 'neutral',
  share,
  href,
}: {
  label: ReactNode;
  value: number | string;
  /** Short unit or note beside the value, e.g. "pts" or "8 items". */
  unit?: string;
  /** Shown as a tooltip on hover or keyboard focus (and always read by screen readers). */
  hint?: ReactNode;
  icon?: keyof typeof STAT_ICONS;
  tone?: StatTone;
  /** 0–1: draws a thin bar along the bottom, e.g. completed out of all points. */
  share?: number;
  /** Makes the whole card a link (e.g. to the board). */
  href?: string;
}) {
  const percent = share === undefined ? null : Math.round(Math.max(0, Math.min(1, share)) * 100);
  const interactive = Boolean(href || hint);
  return (
    <div
      // Focusable when it has a tooltip but no link, so keyboard users can see the hint too.
      tabIndex={hint && !href ? 0 : undefined}
      className={`group relative rounded-lg border ${SURFACES[tone]} px-3 py-2 shadow-tile motion-safe:transition ${
        interactive
          ? 'hover:-translate-y-px hover:border-zinc-300 hover:shadow-card focus-within:border-brand-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700'
          : ''
      }`}
    >
      <dt className="flex items-center gap-1.5 text-xs font-medium text-zinc-600">
        {icon && (
          <span
            aria-hidden="true"
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md shadow-sm ring-1 ring-black/5 ${TONES[tone]}`}
          >
            <svg width="12" height="12" viewBox="0 0 16 16">
              {STAT_ICONS[icon]}
            </svg>
          </span>
        )}
        {href ? (
          // Stretched link: the whole card is clickable, the label stays the link text.
          <Link
            href={href}
            className="after:absolute after:inset-0 after:rounded-lg focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-700"
          >
            {label}
          </Link>
        ) : (
          label
        )}
        {href && (
          <svg
            aria-hidden="true"
            width="12"
            height="12"
            viewBox="0 0 16 16"
            className="ml-auto text-zinc-400 group-hover:text-brand-700"
          >
            <path d="M6 3.5 10.5 8 6 12.5" {...stroke} />
          </svg>
        )}
      </dt>
      <dd className="mt-1 flex items-baseline gap-1">
        <span className="text-xl leading-none font-semibold text-zinc-900 tabular-nums">{value}</span>
        {unit && <span className="text-xs text-zinc-600">{unit}</span>}
        {percent !== null && <span className="ml-auto text-xs text-zinc-500 tabular-nums">{percent}%</span>}
      </dd>
      {percent !== null && (
        <dd aria-hidden="true" className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/80 ring-1 ring-black/5">
          <span className={`block h-full rounded-full ${SHARE_FILL[tone]}`} style={{ width: `${percent}%` }} />
        </dd>
      )}
      {hint && (
        <>
          <dd className="sr-only">{hint}</dd>
          <span
            aria-hidden="true"
            className="pointer-events-none invisible absolute top-full left-3 z-20 mt-1 w-max max-w-56 rounded-md bg-zinc-900 px-2 py-1 text-xs text-white opacity-0 shadow-lg group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 motion-safe:transition-opacity"
          >
            {hint}
          </span>
        </>
      )}
    </div>
  );
}

/** Status colours (reserved for health; always with an icon and a word, never colour alone). */
const HEALTH_STYLE: Record<SprintHealthStatus, { color: string; surface: string; glyph: ReactNode }> = {
  on_track: {
    color: '#0aac23',
    surface: 'bg-green-50 ring-green-200',
    glyph: <path d="M5 8.3 7 10.3 11 5.9" {...stroke} />,
  },
  done: {
    color: '#0aac23',
    surface: 'bg-green-50 ring-green-200',
    glyph: <path d="M5 8.3 7 10.3 11 5.9" {...stroke} />,
  },
  at_risk: {
    color: '#fbb315',
    surface: 'bg-amber-50 ring-amber-200',
    glyph: <path d="M8 4.8v3.8M8 11h.01" {...stroke} />,
  },
  unfinished: {
    color: '#fbb315',
    surface: 'bg-amber-50 ring-amber-200',
    glyph: <path d="M8 4.8v3.8M8 11h.01" {...stroke} />,
  },
  behind: {
    color: '#dc3c3d',
    surface: 'bg-red-50 ring-red-200',
    glyph: <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" {...stroke} />,
  },
  not_started: { color: '#71717a', surface: 'bg-zinc-50 ring-zinc-200', glyph: <path d="M8 5v3l2 1.5" {...stroke} /> },
};

/** "On track" / "At risk" / "Behind" with its icon, and optionally the sentence behind it. */
export function SprintHealthBadge({
  health,
  showDetail = false,
}: {
  health: SprintHealthResult;
  showDetail?: boolean;
}) {
  const style = HEALTH_STYLE[health.status];
  const iconColor = style.color === '#fbb315' ? '#0b0b0b' : '#ffffff';
  if (!showDetail) {
    // Compact chip for inline use (e.g. next to a sprint name).
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-xs font-semibold text-zinc-900 ring-1 ${style.surface}`}
      >
        <span
          aria-hidden="true"
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
          style={{ background: style.color, color: iconColor }}
        >
          <svg width="10" height="10" viewBox="0 0 16 16">
            {style.glyph}
          </svg>
        </span>
        <span className="sr-only">Sprint health: </span>
        {health.label}
      </span>
    );
  }
  return (
    <div className={`inline-flex items-start gap-2 rounded-xl px-3 py-2 ring-1 ${style.surface}`}>
      <span
        aria-hidden="true"
        className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
        // Near-black on the light warning amber, white on the others (status palette label rule).
        style={{ background: style.color, color: style.color === '#fbb315' ? '#0b0b0b' : '#ffffff' }}
      >
        <svg width="14" height="14" viewBox="0 0 16 16">
          {style.glyph}
        </svg>
      </span>
      <span className="text-sm">
        <span className="font-semibold text-zinc-900">
          <span className="sr-only">Sprint health: </span>
          {health.label}
        </span>
        {showDetail && <span className="block text-xs text-zinc-700">{health.detail}</span>}
      </span>
    </div>
  );
}
