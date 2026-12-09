import { PRIORITY_LABELS, TASK_TYPE_LABELS, type TaskPriority, type TaskType } from '@/lib/tasks/constants';

const ICON_SIZE = 16;

const TYPE_STYLES: Record<TaskType, { fill: string; glyph: string; stroke?: number }> = {
  // Glyph paths are drawn on a 16×16 grid, in white, on the coloured tile.
  story: { fill: '#2f9e44', glyph: 'M5 4h6v8l-3-2-3 2z' },
  // Lab flask: a spike is a proof of concept / research experiment.
  spike: {
    fill: '#f08c00',
    glyph: 'M6.3 3.3h3.4M7 3.3v3.4L4.1 11.5a1 1 0 0 0 .9 1.5h6a1 1 0 0 0 .9-1.5L9 6.7V3.3M5.4 9.8h5.2',
    stroke: 1.3,
  },
  // Beetle: head, body, legs.
  bug: {
    fill: '#e03131',
    glyph:
      'M6.3 5.6a1.7 1.7 0 0 1 3.4 0M5.6 7h4.8v2.6a2.4 2.4 0 0 1-4.8 0zM8 7v4.9M3.6 8.2h2M10.4 8.2h2M4 11.6l1.7-.9M12 11.6l-1.7-.9M4.6 5l1.2 1.1M11.4 5l-1.2 1.1',
    stroke: 1.2,
  },
  task: { fill: '#1c7ed6', glyph: 'M4.5 8.2l2.3 2.3 4.7-5', stroke: 1.8 },
  subtask: { fill: '#1c7ed6', glyph: 'M4 4h4v4H4zM8 8h4v4H8z' },
  epic: { fill: '#7048e8', glyph: 'M9 3L5 9h3l-1 4 4-6H8z' },
};

/** Coloured tile identifying the task type. Pass `decorative` when the label is shown next to it. */
export function TaskTypeIcon({ type, decorative = false }: { type: TaskType; decorative?: boolean }) {
  const { fill, glyph, stroke } = TYPE_STYLES[type];
  const isStroke = stroke !== undefined;
  return (
    <svg
      width={ICON_SIZE}
      height={ICON_SIZE}
      viewBox="0 0 16 16"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : TASK_TYPE_LABELS[type]}
      className="shrink-0"
    >
      {!decorative && <title>{TASK_TYPE_LABELS[type]}</title>}
      <rect width="16" height="16" rx="3" fill={fill} />
      <path
        d={glyph}
        fill={isStroke ? 'none' : '#fff'}
        stroke={isStroke ? '#fff' : 'none'}
        strokeWidth={stroke ?? 0}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const PRIORITY_STYLES: Record<TaskPriority, { color: string; path: string }> = {
  urgent: { color: '#c92a2a', path: 'M3 9l5-4 5 4M3 13l5-4 5 4' },
  high: { color: '#e8590c', path: 'M3 11l5-4 5 4' },
  medium: { color: '#e8a10c', path: 'M3 6h10M3 10h10' },
  low: { color: '#1c7ed6', path: 'M3 6l5 4 5-4' },
};

/** Priority glyph. Pass `decorative` when the label is shown next to it. */
export function PriorityIcon({ priority, decorative = false }: { priority: TaskPriority; decorative?: boolean }) {
  const { color, path } = PRIORITY_STYLES[priority];
  const label = `${PRIORITY_LABELS[priority]} priority`;
  return (
    <svg
      width={ICON_SIZE}
      height={ICON_SIZE}
      viewBox="0 0 16 16"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : label}
      className="shrink-0"
    >
      {!decorative && <title>{label}</title>}
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
