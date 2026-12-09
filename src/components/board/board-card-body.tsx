import Link from 'next/link';
import { Avatar } from '@/components/people/avatar';
import type { BoardCard } from '@/lib/services/board';
import type { TaskPriority } from '@/lib/tasks/constants';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';

/** Left-edge colour of a card, by priority. */
export const PRIORITY_ACCENT: Record<TaskPriority, string> = {
  urgent: 'border-l-red-700',
  high: 'border-l-red-500',
  medium: 'border-l-amber-500',
  low: 'border-l-blue-500',
};

/** The content of one board card: key, title, avatar, epic, release, summary line, icons. */
export function BoardCardBody({ card }: { card: BoardCard }) {
  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className={`text-xs text-zinc-600 ${card.done ? 'line-through' : ''}`}>
            {card.taskCode}
            {card.done && <span className="sr-only"> (done)</span>}
          </p>
          <Link
            href={`/tasks/${card.taskCode}`}
            className="mt-0.5 block text-sm text-zinc-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            {card.title}
          </Link>
        </div>
        <span title={card.assigneeName ?? 'Unassigned'} className="shrink-0">
          {card.assigneeId && card.assigneeName ? (
            <Avatar userId={card.assigneeId} name={card.assigneeName} avatar={card.assigneeAvatar} size="md" />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-300 text-xs font-semibold text-zinc-800"
            >
              ?
            </span>
          )}
          <span className="sr-only">Assignee: {card.assigneeName ?? 'Unassigned'}</span>
        </span>
      </div>

      <dl className="mt-2 space-y-0.5 text-xs text-zinc-800">
        <div>
          <dt className="sr-only">Epic</dt>
          <dd className={card.epicTitle ? '' : 'italic'}>{card.epicTitle ?? 'None'}</dd>
        </div>
        <div>
          <dt className="sr-only">Release</dt>
          <dd className={card.releaseName ? '' : 'italic'}>{card.releaseName ?? 'None'}</dd>
        </div>
        <div>
          <dt className="sr-only">Summary</dt>
          <dd className="truncate" title={card.summaryLine ?? undefined}>
            {card.summaryLine ?? 'TBD'}
          </dd>
        </div>
      </dl>

      <div className="mt-2 flex items-center gap-1.5">
        <TaskTypeIcon type={card.type} />
        <PriorityIcon priority={card.priority} />
        <span
          title={
            card.storyPoints === null
              ? 'Not estimated'
              : `Estimate: ${card.storyPoints} story ${card.storyPoints === 1 ? 'point' : 'points'}`
          }
          className="inline-block h-4 min-w-6 rounded-full bg-zinc-200 px-2 text-center text-xs leading-4 font-medium text-zinc-800"
        >
          <span aria-hidden="true">{card.storyPoints ?? ''}</span>
          <span className="sr-only">
            {card.storyPoints === null
              ? 'Not estimated'
              : `Estimate: ${card.storyPoints} story ${card.storyPoints === 1 ? 'point' : 'points'}`}
          </span>
        </span>
      </div>
    </>
  );
}
