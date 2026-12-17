/**
 * Approval steps (docs/design.md §4.2). Plain module (client and server): pure rules only.
 *
 * A status can be marked "requires approval". A ticket that moves into it waits there until someone who runs the
 * project (a Manager, or one of its Scrum Masters) approves or rejects it. Approve moves it to the next status;
 * Reject, with a required comment, sends it back to where it came from. The person who sent it for approval can't
 * approve it themselves.
 */

interface StatusLike {
  id: string;
  name: string;
  category: string;
  order: number;
  requiresApproval: boolean;
}

interface ApprovalLike {
  state: 'pending' | 'approved' | 'rejected';
  statusId: string;
  requestedBy: string;
  returnStatusId: string | null;
}

const byOrder = <T extends StatusLike>(statuses: T[]) => [...statuses].sort((a, b) => a.order - b.order);

/**
 * True while the ticket sits in an approval status without an approval for it. Tickets that were already in the
 * status before it was marked (no approval record) wait too.
 */
export function isAwaitingApproval(
  task: { statusId: string; approval?: ApprovalLike | null },
  statuses: StatusLike[],
): boolean {
  const status = statuses.find((item) => item.id === task.statusId);
  if (!status?.requiresApproval) {
    return false;
  }
  return !(task.approval?.state === 'approved' && task.approval.statusId === task.statusId);
}

/** Where Approve moves the ticket: the next status in the workflow, or null when it is the last one. */
export function statusAfterApproval<T extends StatusLike>(statuses: T[], statusId: string): T | null {
  const sorted = byOrder(statuses);
  const index = sorted.findIndex((status) => status.id === statusId);
  return index >= 0 ? (sorted[index + 1] ?? null) : null;
}

/**
 * Where Reject sends the ticket: the status it came from, if that still exists and isn't an approval step itself;
 * otherwise the nearest earlier status that isn't one; otherwise the first status.
 */
export function statusAfterRejection<T extends StatusLike>(
  statuses: T[],
  task: { statusId: string; approval?: ApprovalLike | null },
): T {
  const sorted = byOrder(statuses);
  const back = sorted.find((status) => status.id === task.approval?.returnStatusId);
  if (back && !back.requiresApproval && back.id !== task.statusId) {
    return back;
  }
  const index = sorted.findIndex((status) => status.id === task.statusId);
  for (let at = index - 1; at >= 0; at -= 1) {
    if (!sorted[at].requiresApproval) {
      return sorted[at];
    }
  }
  return sorted[0];
}

/**
 * Whether a status may be marked "requires approval". Not the first status (new tickets start there, so they would
 * wait for approval as soon as they are created) and not a Done status (approval comes before work is closed).
 */
export function canRequireApproval(statuses: StatusLike[], statusId: string): boolean {
  const sorted = byOrder(statuses);
  const status = sorted.find((item) => item.id === statusId);
  return Boolean(status) && status?.category !== 'done' && sorted[0]?.id !== statusId;
}

/** Shown when a status change is refused because the ticket is waiting for approval. */
export const AWAITING_APPROVAL_MESSAGE =
  'This is waiting for approval. A Manager or the project’s Scrum Master approves or rejects it first.';
