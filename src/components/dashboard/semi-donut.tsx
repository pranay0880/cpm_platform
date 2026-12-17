/**
 * A half donut (180°, left to right over the top) with the total in the middle and a legend with counts.
 * Server-rendered SVG: each segment has a tooltip, the legend states every number, and a screen reader hears one
 * sentence. Segments are separated by a 2px white gap; empty segments are skipped.
 */

export interface SemiDonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Outline colour, so a light fill still stands out on white. */
  stroke?: string;
  /** Optional link for the legend entry. */
  href?: string;
}

const WIDTH = 220;
const HEIGHT = 124;
const CX = WIDTH / 2;
const CY = 112;
const OUTER = 100;
const INNER = 70;
/** Gap between segments, in degrees of arc at the outer edge (≈2px). */
const GAP_DEG = 1.4;

function point(radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + radius * Math.cos(rad), y: CY + radius * Math.sin(rad) };
}

/** Ring segment from `start` to `end` degrees (180 = left, 270 = top, 360 = right). */
function arc(start: number, end: number): string {
  const large = end - start > 180 ? 1 : 0;
  const a = point(OUTER, start);
  const b = point(OUTER, end);
  const c = point(INNER, end);
  const d = point(INNER, start);
  return [
    `M${a.x},${a.y}`,
    `A${OUTER},${OUTER} 0 ${large} 1 ${b.x},${b.y}`,
    `L${c.x},${c.y}`,
    `A${INNER},${INNER} 0 ${large} 0 ${d.x},${d.y}`,
    'Z',
  ].join(' ');
}

export function SemiDonut({
  segments,
  totalLabel,
  summary,
}: {
  segments: SemiDonutSegment[];
  /** Under the big number, e.g. "open tickets". */
  totalLabel: string;
  /** One sentence for screen readers. */
  summary: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const visible = segments.filter((segment) => segment.value > 0);
  const gaps = visible.length > 1 ? (visible.length - 1) * GAP_DEG : 0;
  const usable = 180 - gaps;
  const sweepOf = (value: number) => (value / Math.max(total, 1)) * usable;
  // Each segment starts after the sweeps and gaps of the ones before it.
  const arcs = visible.map((segment, index) => {
    const start = 180 + visible.slice(0, index).reduce((sum, before) => sum + sweepOf(before.value) + GAP_DEG, 0);
    return { segment, path: arc(start, start + sweepOf(segment.value)) };
  });

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full max-w-[16rem]" role="img" aria-label={summary}>
        {/* Track, so an empty or small chart still shows the full half circle. */}
        <path d={arc(180, 360)} fill="#f1f0f8" />
        {arcs.map(({ segment, path }) => (
          <path
            key={segment.key}
            d={path}
            fill={segment.color}
            stroke={segment.stroke}
            strokeWidth={segment.stroke ? 1.5 : undefined}
            strokeLinejoin="round"
            className="transition-opacity hover:opacity-80"
          >
            <title>{`${segment.label}: ${segment.value}`}</title>
          </path>
        ))}
        <text x={CX} y={CY - 18} textAnchor="middle" className="fill-zinc-900" fontSize="30" fontWeight="700">
          {total}
        </text>
        <text x={CX} y={CY} textAnchor="middle" className="fill-zinc-600" fontSize="11">
          {totalLabel}
        </text>
      </svg>
      <ul className="mt-3 flex w-full flex-wrap justify-center gap-x-4 gap-y-1.5 text-sm">
        {segments.map((segment) => {
          const content = (
            <>
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  background: segment.color,
                  boxShadow: segment.stroke ? `inset 0 0 0 1.5px ${segment.stroke}` : undefined,
                }}
              />
              <span className={segment.value === 0 ? 'text-zinc-500' : 'text-zinc-800'}>{segment.label}</span>
              <span
                className={`font-semibold tabular-nums ${segment.value === 0 ? 'text-zinc-400' : 'text-zinc-900'}`}
              >
                {segment.value}
              </span>
            </>
          );
          return (
            <li key={segment.key}>
              {segment.href ? (
                <a
                  href={segment.href}
                  className="flex items-center gap-2 rounded-md px-1.5 py-0.5 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  {content}
                </a>
              ) : (
                <span className="flex items-center gap-2 px-1.5 py-0.5">{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
