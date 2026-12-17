/**
 * Rebuilds a work item's state at any past moment from the activity log, for burndown charts:
 * - sprint membership from `task.sprint_changed`,
 * - status from `task.status_changed`,
 * - story points from `task.updated` rows that changed `storyPoints` (edits and planning poker).
 *
 * Plain module (no database), so it can be unit-tested.
 */

/** The parts of an activity row the timeline reads. */
export interface TimelineEvent {
  action: string;
  at: Date;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export interface TimelineTask {
  sprintId: unknown;
  statusId: string;
  storyPoints?: number | null;
  createdAt: Date;
}

/** ObjectId-like values (anything with toHexString) and strings become strings; anything else null. */
export function idString(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'toHexString' in value && typeof value.toHexString === 'function') {
    return String(value.toHexString());
  }
  return null;
}

const asPoints = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/**
 * The value of `field` at `at`, given its change events in time order. Before the first change it is
 * that change's `before` value; with no changes, the current value.
 */
function valueAt(events: TimelineEvent[], field: string, current: unknown, at: Date): unknown {
  let value: unknown = events.length > 0 ? events[0]?.before?.[field] : current;
  for (const event of events) {
    if (event.at > at) {
      break;
    }
    value = event.after?.[field];
  }
  return value;
}

/** `events` are this task's activity rows, sorted oldest first. */
export function taskTimeline(task: TimelineTask, events: TimelineEvent[], sprintId: string) {
  const changesOf = (action: string, field: string) =>
    events.filter((event) => event.action === action && event.after != null && field in event.after);
  const sprintEvents = changesOf('task.sprint_changed', 'sprintId');
  const statusEvents = changesOf('task.status_changed', 'statusId');
  const pointEvents = changesOf('task.updated', 'storyPoints');
  return {
    inSprint: (at: Date) =>
      at >= task.createdAt && idString(valueAt(sprintEvents, 'sprintId', task.sprintId, at)) === sprintId,
    statusAt: (at: Date) => idString(valueAt(statusEvents, 'statusId', task.statusId, at)),
    pointsAt: (at: Date) => asPoints(valueAt(pointEvents, 'storyPoints', task.storyPoints, at)),
  };
}
