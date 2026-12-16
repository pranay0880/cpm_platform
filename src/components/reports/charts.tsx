'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

/** Series colours, validated together (dataviz validate_palette: lightness, chroma, CVD all pass). */
const BRAND = '#5b4ce0';
const TEAL = '#14b8a6';
/** The ideal line is a reference, not a series: neutral gray. */
const REFERENCE = '#a1a1aa';
const GRID = '#e4e4e7';
const AXIS_TEXT = '#71717a';
const HEIGHT = 260;
const MARGIN = { top: 20, right: 40, bottom: 30, left: 36 };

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

function Legend({ items }: { items: { label: string; color: string; shape: 'line' | 'rect' }[] }) {
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-zinc-700">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.shape === 'line' ? (
            <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ background: item.color }} />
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
  const TOOLTIP_WIDTH = 150;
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

function TooltipRow({ color, value, label }: { color: string; value: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className="h-0.5 w-3 rounded-full" style={{ background: color }} />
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

/** Remaining story points per day against the ideal straight line. */
export function BurndownChart({ data, summary }: { data: BurndownDatum[]; summary: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const max = Math.max(...data.map((point) => Math.max(point.ideal, point.remaining ?? 0)), 1);
  const ticks = yTicks(max);
  const top = ticks[ticks.length - 1] ?? max;
  const x = (index: number) => MARGIN.left + (data.length > 1 ? (index / (data.length - 1)) * plotWidth : 0);
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight;

  const actual = data.flatMap((point, index) => (point.remaining === null ? [] : [{ index, value: point.remaining }]));
  const last = actual[actual.length - 1];
  const linePath = actual.map((point, i) => `${i === 0 ? 'M' : 'L'}${x(point.index)},${y(point.value)}`).join(' ');
  const areaPath =
    actual.length > 1 && last ? `${linePath} L${x(last.index)},${y(0)} L${x(actual[0]?.index ?? 0)},${y(0)} Z` : '';
  const idealPath = data.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(point.ideal)}`).join(' ');
  // Thin the x labels so they never collide (about one per 56px).
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, plotWidth / 56)));

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left - MARGIN.left) / Math.max(1, plotWidth);
    setHover(Math.min(data.length - 1, Math.max(0, Math.round(ratio * (data.length - 1)))));
  };
  const hovered = hover === null ? undefined : data[hover];

  return (
    <div>
      <Legend
        items={[
          { label: 'Remaining', color: BRAND, shape: 'line' },
          { label: 'Ideal', color: REFERENCE, shape: 'line' },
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
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
                <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                  {tick}
                </text>
              </g>
            ))}
            {data.map((point, index) =>
              index % every === 0 || index === data.length - 1 ? (
                <text
                  key={point.label + index}
                  x={x(index)}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  fontSize="11"
                  fill={AXIS_TEXT}
                >
                  {point.label}
                </text>
              ) : null,
            )}
            <path d={idealPath} fill="none" stroke={REFERENCE} strokeWidth="1.5" strokeLinecap="round" />
            {areaPath && <path d={areaPath} fill={BRAND} opacity="0.1" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={BRAND}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {last && (
              <>
                <circle cx={x(last.index)} cy={y(last.value)} r="4" fill={BRAND} stroke="#fff" strokeWidth="2" />
                <text x={x(last.index) + 8} y={y(last.value) - 8} fontSize="12" fontWeight="600" fill="#18181b">
                  {last.value}
                </text>
              </>
            )}
            {hover !== null && hovered && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={MARGIN.top} y2={y(0)} stroke="#a1a1aa" />
                <circle cx={x(hover)} cy={y(hovered.ideal)} r="4" fill={REFERENCE} stroke="#fff" strokeWidth="2" />
                {hovered.remaining !== null && (
                  <circle cx={x(hover)} cy={y(hovered.remaining)} r="4" fill={BRAND} stroke="#fff" strokeWidth="2" />
                )}
              </g>
            )}
          </svg>
        )}
        {hover !== null && hovered && (
          <Tooltip x={x(hover)} width={width}>
            <div className="mb-1 font-medium text-zinc-600">{hovered.label}</div>
            <TooltipRow
              color={BRAND}
              value={hovered.remaining === null ? '—' : pts(hovered.remaining)}
              label="Remaining"
            />
            <TooltipRow color={REFERENCE} value={pts(hovered.ideal)} label="Ideal" />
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
}

const BAR = 24;
const PAIR_GAP = 2;

/** Rounded top (4px), square at the baseline. */
function columnPath(left: number, top: number, bottom: number, width: number): string {
  const r = Math.min(4, (bottom - top) / 2, width / 2);
  if (bottom - top <= 0) {
    return '';
  }
  return `M${left},${bottom} V${top + r} Q${left},${top} ${left + r},${top} H${left + width - r} Q${left + width},${top} ${
    left + width
  },${top + r} V${bottom} Z`;
}

/** Committed vs completed story points for the latest closed sprints, with the average. */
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
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const max = Math.max(...data.map((bar) => Math.max(bar.committed ?? 0, bar.completed)), average ?? 0, 1);
  const ticks = yTicks(max);
  const top = ticks[ticks.length - 1] ?? max;
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight;
  const slot = data.length > 0 ? plotWidth / data.length : plotWidth;
  const center = (index: number) => MARGIN.left + slot * index + slot / 2;
  const hovered = hover === null ? undefined : data[hover];

  return (
    <div>
      <Legend
        items={[
          { label: 'Committed', color: TEAL, shape: 'rect' },
          { label: 'Completed', color: BRAND, shape: 'rect' },
          ...(average === null
            ? []
            : [{ label: `Average completed (${average})`, color: REFERENCE, shape: 'line' as const }]),
        ]}
      />
      <div
        ref={ref}
        role="group"
        aria-label={`${summary} Use the left and right arrow keys to read each sprint.`}
        tabIndex={0}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(event) => keyStep(event, hover, data.length, setHover)}
        onBlur={() => setHover(null)}
        className="relative mt-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        style={{ height: HEIGHT }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
                <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                  {tick}
                </text>
              </g>
            ))}
            {data.map((bar, index) => {
              const c = center(index);
              const lifted = hover === index;
              return (
                <g key={bar.name + index} onPointerEnter={() => setHover(index)}>
                  {/* Hit target: the whole slot, not just the painted bars. */}
                  <rect x={c - slot / 2} y={MARGIN.top} width={slot} height={plotHeight} fill="transparent" />
                  {lifted && (
                    <rect
                      x={c - slot / 2 + 4}
                      y={MARGIN.top}
                      width={slot - 8}
                      height={plotHeight}
                      rx="8"
                      fill="#f4f4f5"
                    />
                  )}
                  {bar.committed !== null && (
                    <path d={columnPath(c - BAR - PAIR_GAP / 2, y(bar.committed), y(0), BAR)} fill={TEAL} />
                  )}
                  <path d={columnPath(c + PAIR_GAP / 2, y(bar.completed), y(0), BAR)} fill={BRAND} />
                  <text
                    x={c + PAIR_GAP / 2 + BAR / 2}
                    y={y(bar.completed) - 6}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="#18181b"
                  >
                    {bar.completed}
                  </text>
                  <text x={c} y={HEIGHT - 8} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>
                    {bar.name.length > 14 ? `${bar.name.slice(0, 13)}…` : bar.name}
                  </text>
                </g>
              );
            })}
            {average !== null && (
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(average)}
                y2={y(average)}
                stroke={REFERENCE}
                strokeWidth="1.5"
                pointerEvents="none"
              />
            )}
          </svg>
        )}
        {hover !== null && hovered && (
          <Tooltip x={center(hover)} width={width}>
            <div className="mb-1 font-medium text-zinc-600">{hovered.name}</div>
            <TooltipRow
              color={TEAL}
              value={hovered.committed === null ? 'not recorded' : pts(hovered.committed)}
              label="Committed"
            />
            <TooltipRow color={BRAND} value={pts(hovered.completed)} label="Completed" />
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
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const max = Math.max(...data.map((point) => Math.max(point.totalCompleted, point.totalStarted)), 1);
  const ticks = yTicks(max);
  const top = ticks[ticks.length - 1] ?? max;
  const x = (index: number) => MARGIN.left + (data.length > 1 ? (index / (data.length - 1)) * plotWidth : 0);
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight;
  const path = (pick: (point: ProgressDatum) => number) =>
    data.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(pick(point))}`).join(' ');
  const completedPath = path((point) => point.totalCompleted);
  const startedPath = path((point) => point.totalStarted);
  const areaPath = data.length > 1 ? `${completedPath} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : '';
  const last = data[data.length - 1];
  const lastIndex = data.length - 1;
  // Thin the x labels so they never collide (about one per 56px).
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, plotWidth / 56)));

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
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
                <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                  {tick}
                </text>
              </g>
            ))}
            {data.map((point, index) =>
              index % every === 0 || index === lastIndex ? (
                <text
                  key={point.label + index}
                  x={x(index)}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  fontSize="11"
                  fill={AXIS_TEXT}
                >
                  {point.label}
                </text>
              ) : null,
            )}
            {areaPath && <path d={areaPath} fill={BRAND} opacity="0.1" />}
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
                <text x={x(lastIndex) + 8} y={y(last.totalCompleted) - 8} fontSize="12" fontWeight="600" fill="#18181b">
                  {last.totalCompleted}
                </text>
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
