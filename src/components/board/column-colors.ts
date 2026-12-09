import type { StatusCategory } from '@/lib/tasks/constants';

/**
 * Header colours for board columns: a light tint with dark text (AA contrast) and a
 * strong top border carrying the colour.
 * Red is reserved for a Blocked status.
 */
const BY_STATUS: Record<string, string> = {
  todo: 'border-t-zinc-400 bg-zinc-100 text-zinc-800',
  ready: 'border-t-violet-500 bg-violet-50 text-violet-900',
  in_progress: 'border-t-yellow-400 bg-yellow-50 text-yellow-900',
  in_review: 'border-t-orange-500 bg-orange-50 text-orange-900',
  done: 'border-t-green-600 bg-green-50 text-green-900',
  blocked: 'border-t-red-600 bg-red-50 text-red-900',
};

/** Fallback for custom statuses, by category. */
const BY_CATEGORY: Record<StatusCategory, string> = {
  todo: BY_STATUS.todo,
  in_progress: BY_STATUS.in_progress,
  done: BY_STATUS.done,
};

export function columnHeaderColor(statusId: string, category: StatusCategory): string {
  return BY_STATUS[statusId] ?? BY_CATEGORY[category];
}
