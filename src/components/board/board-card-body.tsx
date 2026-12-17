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

/** The content of one board card: key, title, epic and release pills, summary line, badges, points, avatar. */
export function BoardCardBody({
  card,
  href,
  selected = false,
}: {
  card: BoardCard;
  /** Where the title links: the board with this ticket open in the side panel. */
  href: string;
  /** This ticket is the one open in the side panel. */
  selected?: boolean;
}) {
  const pointsLabel =
    card.storyPoints === null
      ? 'Not estimated'
      : `Estimate: ${card.storyPoints} story ${card.storyPoints === 1 ? 'point' : 'points'}`;
  return (
    <>
      <p className="flex items-center gap-1.5 text-xs text-zinc-500">
        <TaskTypeIcon type={card.type} />
        <span className={`font-semibold tabular-nums ${card.done ? 'line-through' : ''}`}>{card.taskCode}</span>
        {card.done && (
          <span className="ml-auto rounded-full bg-green-50 px-1.5 text-[11px] font-semibold text-green-800 ring-1 ring-green-200">
            ✓ Done
          </span>
        )}
      </p>
      <Link
        href={href}
        scroll={false}
        aria-current={selected ? 'true' : undefined}
        className={`mt-1 line-clamp-3 block text-sm leading-snug font-semibold hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
          selected ? 'text-brand-800' : card.done ? 'text-zinc-500' : 'text-zinc-900'
        }`}
      >
        {card.title}
      </Link>

      {(card.epicTitle || card.releaseName) && (
        <dl className="mt-2 flex flex-wrap gap-1 text-[11px]">
          {card.epicTitle && (
            <div className="max-w-full">
              <dt className="sr-only">Epic</dt>
              <dd
                title={`Epic: ${card.epicTitle}`}
                className="truncate rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-800 ring-1 ring-violet-200"
              >
                {card.epicTitle}
              </dd>
            </div>
          )}
          {card.releaseName && (
            <div className="max-w-full">
              <dt className="sr-only">Release</dt>
              <dd
                title={`Release: ${card.releaseName}`}
                className="truncate rounded-full bg-teal-50 px-2 py-0.5 font-medium text-teal-800 ring-1 ring-teal-200"
              >
                <span aria-hidden="true">◆ </span>
                {card.releaseName}
              </dd>
            </div>
          )}
        </dl>
      )}
      {card.summaryLine && (
        <p className="mt-1.5 truncate text-xs text-zinc-600" title={card.summaryLine}>
          <span className="sr-only">Summary: </span>
          {card.summaryLine}
        </p>
      )}

      {(card.blockedReason || card.awaitingApproval) && (
        <p className="mt-2 flex flex-wrap gap-1">
          {card.blockedReason && (
            <span
              title={`Blocked: ${card.blockedReason}`}
              className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 ring-1 ring-red-200"
            >
              <span aria-hidden="true">⛔</span>
              Blocked
              <span className="sr-only">: {card.blockedReason}</span>
            </span>
          )}
          {card.awaitingApproval && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
              <span aria-hidden="true">⏳</span>
              Awaiting approval
            </span>
          )}
        </p>
      )}

      <div className="mt-2.5 flex items-center gap-2 border-t border-zinc-100 pt-2">
        <PriorityIcon priority={card.priority} />
        <span
          title={pointsLabel}
          className={`inline-flex h-5 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
            card.storyPoints === null ? 'border border-dashed border-zinc-300 text-zinc-400' : 'bg-zinc-100 text-zinc-800'
          }`}
        >
          <span aria-hidden="true">{card.storyPoints ?? '–'}</span>
          <span className="sr-only">{pointsLabel}</span>
        </span>
        <span title={card.assigneeName ?? 'Unassigned'} className="ml-auto shrink-0">
          {card.assigneeId && card.assigneeName ? (
            <Avatar userId={card.assigneeId} name={card.assigneeName} avatar={card.assigneeAvatar} />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-zinc-300 text-[11px] text-zinc-400"
            >
              ?
            </span>
          )}
          <span className="sr-only">Assignee: {card.assigneeName ?? 'Unassigned'}</span>
        </span>
      </div>
    </>
  );
}
