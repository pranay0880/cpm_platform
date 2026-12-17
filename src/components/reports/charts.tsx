'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

/** Series colours, validated together (dataviz validate_palette: lightness, chroma, CVD all pass). */
const BRAND = '#5b4ce0';
const TEAL = '#14b8a6';
/** Reference lines (ideal, average) are not series: secondary ink, dashed 1.5px. */
const REFERENCE = '#71717a';
const GRID = '#e4e4e7';
const BASELINE = '#d4d4d8';
const AXIS_TEXT = '#71717a';
const INK = '#18181b';
const HEIGHT = 280;
const MARGIN = { top: 24, right: 56, bottom: 34, left: 40 };
const DASH = '6 4';

/** A gradient id that is safe inside url(#…) (React ids contain colons). */
function useGradientId(prefix: string) {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

/** Straight segments from point to point: each day's value is exactly where the line turns. */
function linePath(points: { x: number; y: number }[]): string {
  return points.map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
}

/** Vertical wash under a line: the series hue fading to nothing at the baseline. */
function AreaGradient({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity="0.22" />
        <stop offset="100%" stopColor={color} stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

/** Hairline grid with y tick values, and the baseline. */
function GridAndAxis({ ticks, y, width }: { ticks: number[]; y: (value: number) => number; width: number }) {
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(tick)}
            y2={y(tick)}
            stroke={tick === 0 ? BASELINE : GRID}
          />
          <text x={MARGIN.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
            {tick}
          </text>
        </g>
      ))}
    </>
  );
}

/** Day labels along the bottom, thinned so they never collide; the first and last always show. */
function XLabels({
  labels,
  x,
  plotWidth,
  highlight,
}: {
  labels: string[];
  x: (index: number) => number;
  plotWidth: number;
  highlight?: number | null;
}) {
  const every = Math.max(1, Math.ceil(labels.length / Math.max(1, plotWidth / 64)));
  const last = labels.length - 1;
  return (
    <>
      {labels.map((label, index) => {
        const show = index === 0 || index === last || (index % every === 0 && last - index >= every);
        return show ? (
          <text
            key={label + index}
            x={x(index)}
            y={HEIGHT - 10}
            textAnchor={index === 0 ? 'start' : index === last ? 'end' : 'middle'}
            fontSize="11"
            fontWeight={highlight === index ? 600 : 400}
            fill={highlight === index ? INK : AXIS_TEXT}
          >
            {label}
          </text>
        ) : null;
      })}
    </>
  );
}

/** Width of the element, kept current with a ResizeObserver. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Clean y ticks: 0 and up to 4 more at a round step covering `max`. */
function yTicks(max: number): number[] {
  const top = Math.max(1, max);
  const rough = top / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => value >= rough) ?? rough;
  const ticks = [];
  for (let value = 0; value < top + step; value += step) {
    ticks.push(Math.round(value * 100) / 100);
  }
  return ticks;
}

function Legend({ items }: { items: { label: string; color: string; shape: 'line' | 'dash' | 'rect' }[] }) {
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-zinc-700">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.shape === 'line' ? (
            <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ background: item.color }} />
          ) : item.shape === 'dash' ? (
            <svg aria-hidden="true" width="16" height="2" className="overflow-visible">
              <line x1="0" x2="16" y1="1" y2="1" stroke={item.color} strokeWidth="1.5" strokeDasharray="4 3" />
            </svg>
          ) : (
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} />
          )}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const TOOLTIP_WIDTH = 176;
  const left = Math.min(Math.max(x - TOOLTIP_WIDTH / 2, 0), Math.max(0, width - TOOLTIP_WIDTH));
  return (
    <div
      className="pointer-events-none absolute top-0 z-10 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs shadow-pop"
      style={{ left, width: TOOLTIP_WIDTH }}
    >
      {children}
    </div>
  );
}

function TooltipRow({
  color,
  value,
  label,
  dashed,
}: {
  color: string;
  value: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      {dashed ? (
        <svg aria-hidden="true" width="12" height="2" className="overflow-visible">
          <line x1="0" x2="12" y1="1" y2="1" stroke={color} strokeWidth="1.5" strokeDasharray="3 2" />
        </svg>
      ) : (
        <span aria-hidden="true" className="h-0.5 w-3 rounded-full" style={{ background: color }} />
      )}
      <span className="font-semibold text-zinc-900">{value}</span>
      <span className="text-zinc-600">{label}</span>
    </div>
  );
}

/** Arrow keys move the highlighted index; Escape clears it. */
function keyStep(event: KeyboardEvent, current: number | null, count: number, set: (index: number | null) => void) {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    set(Math.min(count - 1, Math.max(0, (current ?? (delta > 0 ? -1 : count)) + delta)));
  } else if (event.key === 'Escape') {
    set(null);
  }
}

export interface BurndownDatum {
  label: string;
  remaining: number | null;
  ideal: number;
}

const pts = (value: number) => `${value} ${value === 1 ? 'pt' : 'pts'}`;

/**
 * Remaining story points per day (straight line over a soft wash) against the ideal straight line (dashed reference).
 * In a sprint still running, "Today" marks the latest day; the line ends there with what is left.
 */
export function BurndownChart({ data, summary }: { data: BurndownDatum[]; summary: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useGradientId('burndown');
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const max = Math.max(...data.map((point) => Math.max(point.ideal, point.remaining ?? 0)), 1);
  const ticks = yTicks(max);
  const top = ticks[ticks.length - 1] ?? max;
  const x = (index: number) => MARGIN.left + (data.length > 1 ? (index / (data.length - 1)) * plotWidth : 0);
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight;

  const actual = data.flatMap((point, index) => (point.remaining === null ? [] : [{ index, value: point.remaining }]));
  const last = actual[actual.length - 1];
  const remainingPath = linePath(actual.map((point) => ({ x: x(point.index), y: y(point.value) })));
  const areaPath =
    actual.length > 1 && last
      ? `${remainingPath} L${x(last.index)},${y(0)} L${x(actual[0]?.index ?? 0)},${y(0)} Z`
      : '';
  const idealPath = data.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(point.ideal)}`).join(' ');
  // A sprint still running: its line stops before the last day, at today.
  const today = last && last.index < data.length - 1 ? last.index : null;

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - MARGIN.left) / Math.max(1, plotWidth);
    setHover(Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1)))));
  };
  const hovered = hover === null ? undefined : data[hover];
  const gap = hovered && hovered.remaining !== null ? Math.round((hovered.remaining - hovered.ideal) * 10) / 10 : null;

  return (
    <div>
      <Legend
        items={[
          { label: 'Remaining', color: BRAND, shape: 'line' },
          { label: 'Ideal', color: REFERENCE, shape: 'dash' },
        ]}
      />
      <div
        ref={ref}
        role="group"
        aria-label={`${summary} Use the left and right arrow keys to read each day.`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(event) => keyStep(event, hover, data.length, setHover)}
        onBlur={() => setHover(null)}
        className="relative mt-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        style={{ height: HEIGHT }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            <AreaGradient id={gradient} color={BRAND} />
            <GridAndAxis ticks={ticks} y={y} width={width} />
            <XLabels labels={data.map((point) => point.label)} x={x} plotWidth={plotWidth} highlight={today} />
            {today !== null && (
              <g>
                <line x1={x(today)} x2={x(today)} y1={MARGIN.top - 6} y2={y(0)} stroke={BASELINE} />
                <text x={x(today)} y={MARGIN.top - 10} textAnchor="middle" fontSize="11" fontWeight="600" fill={INK}>
                  Today
                </text>
              </g>
            )}
            {areaPath && <path d={areaPath} fill={`url(#${gradient})`} />}
            <path
              d={idealPath}
              fill="none"
              stroke={REFERENCE}
              strokeWidth="1.5"
              strokeDasharray={DASH}
              strokeLinecap="round"
            />
            {remainingPath && (
              <path
                d={remainingPath}
                fill="none"
                stroke={BRAND}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {last && (
              <>
                <circle cx={x(last.index)} cy={y(last.value)} r="4.5" fill={BRAND} stroke="#fff" strokeWidth="2" />
                <text
                  x={x(last.index) + (last.index === data.length - 1 ? -8 : 8)}
                  y={y(last.value) - 10}
                  textAnchor={last.index === data.length - 1 ? 'end' : 'start'}
                  fontSize="12"
                  fontWeight="600"
                  fill={INK}
                >
                  {pts(last.value)} left
                </text>
              </>
            )}
            {hover !== null && hovered && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={MARGIN.top} y2={y(0)} stroke="#a1a1aa" />
                <circle cx={x(hover)} cy={y(hovered.ideal)} r="4" fill={REFERENCE} stroke="#fff" strokeWidth="2" />
                {hovered.remaining !== null && (
                  <circle cx={x(hover)} cy={y(hovered.remaining)} r="4.5" fill={BRAND} stroke="#fff" strokeWidth="2" />
                )}
              </g>
            )}
          </svg>
        )}
        {hover !== null && hovered && (
          <Tooltip x={x(hover)} width={width}>
            <div className="mb-1 font-medium text-zinc-600">
              {hovered.label}
              {hover === today ? ' · today' : ''}
            </div>
            <TooltipRow
              color={BRAND}
              value={hovered.remaining === null ? '—' : pts(hovered.remaining)}
              label="Remaining"
            />
            <TooltipRow color={REFERENCE} value={pts(hovered.ideal)} label="Ideal" dashed />
            {gap !== null && (
              <div className="mt-1 border-t border-zinc-100 pt-1 text-zinc-600">
                {gap > 0 ? `${pts(gap)} behind ideal` : gap < 0 ? `${pts(-gap)} ahead of ideal` : 'On the ideal line'}
              </div>
            )}
          </Tooltip>
        )}
      </div>
    </div>
  );
}

export interface VelocityDatum {
  name: string;
  committed: number | null;
  completed: number;
  /** The active sprint: points so far, drawn with a dashed outline. */
  inProgress?: boolean;
}

/** Widest a sprint's bar gets, so a few sprints don't turn into slabs across a wide card. */
const VELOCITY_BAR_MAX = 64;
const VELOCITY_HEIGHT = 300;
const TEAL_TRACK = '#ccfbf1';
const TEAL_EDGE = '#5eead4';
const BRAND_LIGHT = '#8b7ff5';

/** Rounded top corners (r), square at the baseline; a short stub when the value is 0 so the bar still shows. */
function roundedColumn(left: number, top: number, bottom: number, width: number, r = 6): string {
  const height = Math.max(bottom - top, 3);
  const t = bottom - height;
  const radius = Math.min(r, height, width / 2);
  return `M${left},${bottom} V${t + radius} Q${left},${t} ${left + radius},${t} H${left + width - radius} Q${left + width},${t} ${left + width},${t + radius} V${bottom} Z`;
}

/**
 * Committed vs completed per sprint as bullet bars: a light teal bar for what was committed, with the solid purple
 * completed bar inside it, so the share of the plan that got done reads at a glance. The sprint in progress has a
 * dashed outline. The average of completed sprints is a dashed purple line with a pill label.
 */
export function VelocityChart({
  data,
  average,
  summary,
}: {
  data: VelocityDatum[];
  average: number | null;
  summary: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useGradientId('velocity');
  const margin = { top: 28, right: 64, bottom: 48, left: 40 };
  const plotWidth = Math.max(0, width - margin.left - margin.right);
  const plotHeight = VELOCITY_HEIGHT - margin.top - margin.bottom;
  const max = Math.max(...data.map((bar) => Math.max(bar.committed ?? 0, bar.completed)), average ?? 0, 1);
  const ticks = yTicks(max);
  const top = ticks[ticks.length - 1] ?? max;
  const y = (value: number) => margin.top + plotHeight - (value / top) * plotHeight;
  const slot = data.length > 0 ? plotWidth / data.length : plotWidth;
  const barWidth = Math.max(20, Math.min(VELOCITY_BAR_MAX, slot * 0.42));
  const center = (index: number) => margin.left + slot * index + slot / 2;
  const nameChars = Math.max(6, Math.floor(slot / 6.4));
  const hovered = hover === null ? undefined : data[hover];
  const percent = (bar: VelocityDatum) => (bar.committed ? Math.round((bar.completed / bar.committed) * 100) : null);

  return (
    <div>
      <ul className="flex flex-wrap items-center gap-4 text-xs text-zinc-700">
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-[3px]"
            style={{ background: TEAL_TRACK, boxShadow: `inset 0 0 0 1.5px ${TEAL_EDGE}` }}
          />
          Committed
        </li>
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-[3px]"
            style={{ background: `linear-gradient(${BRAND_LIGHT}, ${BRAND})` }}
          />
          Completed
        </li>
        {average !== null && (
          <li className="flex items-center gap-1.5">
            <svg aria-hidden="true" width="18" height="2" className="overflow-visible">
              <line x1="0" x2="18" y1="1" y2="1" stroke={BRAND} strokeWidth="1.5" strokeDasharray="4 3" />
            </svg>
            Average ({pts(average)})
          </li>
        )}
        {data.some((bar) => bar.inProgress) && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded-[3px] border border-dashed border-zinc-400" />
            In progress
          </li>
        )}
      </ul>
      <div
        ref={ref}
        role="group"
        aria-label={`${summary} Use the left and right arrow keys to read each sprint.`}
        tabIndex={0}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(event) => keyStep(event, hover, data.length, setHover)}
        onBlur={() => setHover(null)}
        className="relative mt-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        style={{ height: VELOCITY_HEIGHT }}
      >
        {width > 0 && (
          <svg width={width} height={VELOCITY_HEIGHT} aria-hidden="true" className="block">
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={BRAND_LIGHT} />
                <stop offset="100%" stopColor={BRAND} />
              </linearGradient>
            </defs>
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={margin.left}
                  x2={width - margin.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={tick === 0 ? BASELINE : GRID}
                  strokeDasharray={tick === 0 ? undefined : '2 4'}
                />
                <text x={margin.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                  {tick}
                </text>
              </g>
            ))}
            {data.map((bar, index) => {
              const c = center(index);
              const left = c - barWidth / 2;
              const share = percent(bar);
              const lifted = hover === index;
              const labelTop = Math.min(y(bar.committed ?? 0), y(bar.completed));
              const label = bar.name.length > nameChars ? `${bar.name.slice(0, nameChars - 1)}…` : bar.name;
              return (
                <g key={bar.name + index} onPointerEnter={() => setHover(index)}>
                  {/* Hit target: the whole slot, not just the painted bar. */}
                  <rect x={c - slot / 2} y={margin.top} width={slot} height={plotHeight} fill="transparent" />
                  {lifted && (
                    <rect
                      x={c - Math.min(slot / 2 - 4, barWidth)}
                      y={margin.top - 8}
                      width={Math.min(slot - 8, barWidth * 2)}
                      height={plotHeight + 8}
                      rx="12"
                      fill="#f5f4fb"
                    />
                  )}
                  {bar.committed !== null && bar.committed > 0 && (
                    <path
                      d={roundedColumn(left, y(bar.committed), y(0), barWidth, 8)}
                      fill={TEAL_TRACK}
                      stroke={bar.inProgress ? '#a1a1aa' : TEAL_EDGE}
                      strokeWidth="1.5"
                      strokeDasharray={bar.inProgress ? '4 3' : undefined}
                    />
                  )}
                  <path
                    d={roundedColumn(left + 5, y(bar.completed), y(0) - 0.75, barWidth - 10, 6)}
                    fill={`url(#${gradient})`}
                  />
                  <text x={c} y={labelTop - 8} textAnchor="middle" fontSize="12" fontWeight="700" fill={INK}>
                    {bar.completed}
                    {bar.committed !== null && (
                      <tspan fontWeight="400" fill={AXIS_TEXT}>
                        {' '}
                        / {bar.committed}
                      </tspan>
                    )}
                  </text>
                  <text x={c} y={VELOCITY_HEIGHT - 26} textAnchor="middle" fontSize="12" fontWeight="500" fill={INK}>
                    <title>{bar.name}</title>
                    {label}
                  </text>
                  <text x={c} y={VELOCITY_HEIGHT - 10} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>
                    {bar.inProgress ? 'In progress' : share === null ? '—' : `${share}% done`}
                  </text>
                </g>
              );
            })}
            {average !== null && (
              <g pointerEvents="none">
                <line
                  x1={margin.left}
                  x2={width - margin.right}
                  y1={y(average)}
                  y2={y(average)}
                  stroke={BRAND}
                  strokeOpacity="0.7"
                  strokeWidth="1.5"
                  strokeDasharray={DASH}
                />
                <rect x={width - margin.right + 6} y={y(average) - 10} width="52" height="20" rx="10" fill="#efedff" />
                <text
                  x={width - margin.right + 32}
                  y={y(average)}
                  dy="0.32em"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#3a2d9e"
                >
                  Avg {average}
                </text>
              </g>
            )}
          </svg>
        )}
        {hover !== null && hovered && (
          <Tooltip x={center(hover)} width={width}>
            <div className="mb-1 font-medium text-zinc-700">
              {hovered.name}
              {hovered.inProgress && <span className="ml-1 text-zinc-500">(in progress)</span>}
            </div>
            <TooltipRow
              color={TEAL}
              value={hovered.committed === null ? 'not recorded' : pts(hovered.committed)}
              label="Committed"
            />
            <TooltipRow color={BRAND} value={pts(hovered.completed)} label="Completed" />
            {percent(hovered) !== null && (
              <div className="mt-1 text-zinc-600">{percent(hovered)}% of the commitment done</div>
            )}
          </Tooltip>
        )}
      </div>
    </div>
  );
}

export interface ProgressDatum {
  label: string;
  /** Running totals for the period, which the lines plot. */
  totalCompleted: number;
  totalStarted: number;
  /** That day's points, shown in the tooltip. */
  completedPoints: number;
  startedPoints: number;
}

/** Running totals of story points started and completed, one point per day. */
export function ProgressLineChart({ data, summary }: { data: ProgressDatum[]; summary: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useGradientId('progress');
  const startedGradient = useGradientId('progress-started');
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const max = Math.max(...data.map((point) => Math.max(point.totalCompleted, point.totalStarted)), 1);
  const ticks = yTicks(max);
  const top = ticks[ticks.length - 1] ?? max;
  const x = (index: number) => MARGIN.left + (data.length > 1 ? (index / (data.length - 1)) * plotWidth : 0);
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight;
  const path = (pick: (point: ProgressDatum) => number) =>
    linePath(data.map((point, index) => ({ x: x(index), y: y(pick(point)) })));
  const completedPath = path((point) => point.totalCompleted);
  const startedPath = path((point) => point.totalStarted);
  const toBaseline = (line: string) =>
    data.length > 1 ? `${line} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : '';
  const areaPath = toBaseline(completedPath);
  const startedAreaPath = toBaseline(startedPath);
  const last = data[data.length - 1];
  const lastIndex = data.length - 1;

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - MARGIN.left) / Math.max(1, plotWidth);
    setHover(Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1)))));
  };
  const hovered = hover === null ? undefined : data[hover];
  const withDay = (total: number, day: number) => `${pts(total)}${day ? ` (+${day})` : ''}`;

  return (
    <div>
      <Legend
        items={[
          { label: 'Completed', color: BRAND, shape: 'line' },
          { label: 'Started', color: TEAL, shape: 'line' },
        ]}
      />
      <div
        ref={ref}
        role="group"
        aria-label={`${summary} Use the left and right arrow keys to read each day.`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(event) => keyStep(event, hover, data.length, setHover)}
        onBlur={() => setHover(null)}
        className="relative mt-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        style={{ height: HEIGHT }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            <AreaGradient id={gradient} color={BRAND} />
            <AreaGradient id={startedGradient} color={TEAL} />
            <GridAndAxis ticks={ticks} y={y} width={width} />
            <XLabels labels={data.map((point) => point.label)} x={x} plotWidth={plotWidth} />
            {/* Started (always at or above Completed) washes first, Completed's wash sits on top of it. */}
            {startedAreaPath && <path d={startedAreaPath} fill={`url(#${startedGradient})`} />}
            {areaPath && <path d={areaPath} fill={`url(#${gradient})`} />}
            <path
              d={startedPath}
              fill="none"
              stroke={TEAL}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={completedPath}
              fill="none"
              stroke={BRAND}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {last && (
              <>
                <circle cx={x(lastIndex)} cy={y(last.totalStarted)} r="4" fill={TEAL} stroke="#fff" strokeWidth="2" />
                <circle
                  cx={x(lastIndex)}
                  cy={y(last.totalCompleted)}
                  r="4"
                  fill={BRAND}
                  stroke="#fff"
                  strokeWidth="2"
                />
                <text x={x(lastIndex) + 8} y={y(last.totalCompleted) - 8} fontSize="12" fontWeight="600" fill={INK}>
                  {pts(last.totalCompleted)}
                </text>
                {/* Label the Started end too, unless it would sit on top of the Completed label. */}
                {Math.abs(y(last.totalStarted) - y(last.totalCompleted)) > 16 && (
                  <text x={x(lastIndex) + 8} y={y(last.totalStarted) - 8} fontSize="12" fontWeight="600" fill={INK}>
                    {pts(last.totalStarted)}
                  </text>
                )}
              </>
            )}
            {hover !== null && hovered && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={MARGIN.top} y2={y(0)} stroke="#a1a1aa" />
                <circle cx={x(hover)} cy={y(hovered.totalStarted)} r="4" fill={TEAL} stroke="#fff" strokeWidth="2" />
                <circle cx={x(hover)} cy={y(hovered.totalCompleted)} r="4" fill={BRAND} stroke="#fff" strokeWidth="2" />
              </g>
            )}
          </svg>
        )}
        {hover !== null && hovered && (
          <Tooltip x={x(hover)} width={width}>
            <div className="mb-1 font-medium text-zinc-600">{hovered.label}</div>
            <TooltipRow
              color={BRAND}
              value={withDay(hovered.totalCompleted, hovered.completedPoints)}
              label="Completed"
            />
            <TooltipRow color={TEAL} value={withDay(hovered.totalStarted, hovered.startedPoints)} label="Started" />
          </Tooltip>
        )}
      </div>
    </div>
  );
}
