/**
 * Horizontal bars shared by dashboards, releases and reports, styled like the charts in charts.tsx:
 * the same series colours (brand = done, teal = in progress), rounded ends, a 2px gap between segments,
 * a legend for every multi-part bar, and the numbers written out so colour is never the only cue.
 * Server-safe (no hooks).
 */

export const BAR_TONES = {
  done: { fill: 'bg-brand-600', swatch: 'bg-brand-600' },
  progress: { fill: 'bg-teal-500', swatch: 'bg-teal-500' },
  todo: { fill: 'bg-zinc-200', swatch: 'bg-zinc-200 ring-1 ring-inset ring-zinc-300' },
} as const;
export type BarTone = keyof typeof BAR_TONES;

const HEIGHTS = { sm: 'h-2', md: 'h-2.5', lg: 'h-3' } as const;

export interface BarSegment {
  label: string;
  value: number;
  tone: BarTone;
}

/** Swatches with labels (and counts, when given), e.g. "■ Done 4  ■ In progress 2  ■ To do 6". */
export function BarLegend({ segments, showValues = true }: { segments: BarSegment[]; showValues?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-700">
      {segments.map((segment) => (
        <li key={segment.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${BAR_TONES[segment.tone].swatch}`} />
          {segment.label}
          {showValues && <span className="font-semibold text-zinc-900 tabular-nums">{segment.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * One bar split into parts (done / in progress / to do). Parts are separated by a 2px gap; an empty bar shows
 * the track only. `total` defaults to the sum, so a bar can be scaled against a team maximum instead.
 */
export function SegmentedBar({
  segments,
  label,
  total,
  size = 'md',
  className = '',
}: {
  segments: BarSegment[];
  /** Read by screen readers and shown as the tooltip, e.g. "4 done, 2 in progress, 6 to do". */
  label: string;
  total?: number;
  size?: keyof typeof HEIGHTS;
  className?: string;
}) {
  const sum = segments.reduce((acc, segment) => acc + segment.value, 0);
  const scale = Math.max(total ?? sum, 1);
  const visible = segments.filter((segment) => segment.value > 0);
  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className={`flex w-full gap-0.5 overflow-hidden rounded-full bg-zinc-100 ${HEIGHTS[size]} ${className}`}
    >
      {visible.map((segment, index) => (
        <span
          key={segment.label}
          className={`h-full ${BAR_TONES[segment.tone].fill} ${index === 0 ? 'rounded-l-full' : ''} ${
            index === visible.length - 1 ? 'rounded-r-full' : ''
          }`}
          style={{ width: `${(segment.value / scale) * 100}%` }}
        />
      ))}
    </div>
  );
}

/**
 * Percent done, with an optional marker where the schedule says it should be by now. The percentage is written
 * beside the bar, and a short line underneath says whether it's ahead of or behind the schedule.
 */
export function ProgressMeter({
  percent,
  expected = null,
  label,
  size = 'md',
  caption,
  showStatus = false,
}: {
  percent: number;
  /** Where the schedule expects it to be (0–100), or null when it has no dates. */
  expected?: number | null;
  label: string;
  size?: keyof typeof HEIGHTS;
  /** Text after the percentage, e.g. "of 12 items". */
  caption?: string;
  /** Show "8% behind schedule" under the bar. */
  showStatus?: boolean;
}) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const mark = expected === null ? null : Math.max(0, Math.min(100, Math.round(expected)));
  const gap = mark === null ? null : value - mark;
  const status =
    gap === null
      ? null
      : Math.abs(gap) <= 5
        ? { text: 'On schedule', className: 'text-green-800' }
        : gap > 0
          ? { text: `${gap}% ahead of schedule`, className: 'text-green-800' }
          : { text: `${-gap}% behind schedule`, className: gap < -20 ? 'text-red-800' : 'text-amber-800' };
  return (
    <div className="w-full">
      <div className="flex items-center gap-2">
        <div className={`relative flex-1 rounded-full bg-zinc-100 ${HEIGHTS[size]}`}>
          <div
            role="progressbar"
            aria-label={label}
            aria-valuenow={value}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${value}% done${mark === null ? '' : `, ${mark}% expected by now`}`}
            className="h-full rounded-full bg-brand-600 motion-safe:transition-[width] motion-safe:duration-500"
            style={{ width: `${value}%` }}
          />
          {mark !== null && (
            <span
              aria-hidden="true"
              title={`Expected by now: ${mark}%`}
              className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-zinc-800 ring-2 ring-white"
              style={{ left: `calc(${mark}% - 1px)` }}
            />
          )}
        </div>
        <span className="shrink-0 text-right text-xs text-zinc-800 tabular-nums">
          <span className="font-semibold text-zinc-900">{value}%</span>
          {caption ? ` ${caption}` : ''}
        </span>
      </div>
      {showStatus && status && <p className={`mt-1 text-xs font-medium ${status.className}`}>{status.text}</p>}
    </div>
  );
}

/** Explains the schedule marker once per panel. */
export function ExpectedMarkerKey() {
  return (
    <p className="flex items-center gap-1.5 text-xs text-zinc-600">
      <span aria-hidden="true" className="inline-block h-3 w-0.5 rounded-full bg-zinc-800" />
      Marker = where it should be by now, from its dates
    </p>
  );
}
