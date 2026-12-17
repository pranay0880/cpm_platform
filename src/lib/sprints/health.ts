/**
 * Sprint health from its burndown: is the work left on track against the ideal line? Plain module (client and
 * server), pure.
 *
 * Compares the latest actual "remaining" with the ideal line on the same day. Within 5% of the starting scope above
 * ideal counts as on track (a day's lag is normal); up to 20% is at risk; more, or past the end date with work left,
 * is behind. A completed sprint reports whether everything got done.
 */

export type SprintHealthStatus = 'on_track' | 'at_risk' | 'behind' | 'done' | 'unfinished' | 'not_started';

export interface SprintHealthResult {
  status: SprintHealthStatus;
  /** Short word for the badge, e.g. "On track". */
  label: string;
  /** One sentence with the numbers behind it. */
  detail: string;
}

interface Point {
  remaining: number | null;
  ideal: number;
}

const ON_TRACK_SHARE = 0.05;
const AT_RISK_SHARE = 0.2;

const pts = (value: number) => `${Math.round(value * 10) / 10} ${value === 1 ? 'pt' : 'pts'}`;

export function sprintHealth(input: {
  state: 'active' | 'planned' | 'closed';
  burndown: Point[];
  startPoints: number;
  remainingPoints: number;
  /** True when an active sprint has passed its end date. */
  overdue?: boolean;
}): SprintHealthResult {
  const { state, burndown, startPoints, remainingPoints } = input;
  if (state === 'planned') {
    return { status: 'not_started', label: 'Not started', detail: 'Its burndown starts when the sprint does.' };
  }
  if (state === 'closed') {
    return remainingPoints <= 0
      ? { status: 'done', label: 'Completed', detail: 'All the work in it was done.' }
      : {
          status: 'unfinished',
          label: 'Completed with work left',
          detail: `${pts(remainingPoints)} were not done when it was completed.`,
        };
  }
  if (remainingPoints <= 0) {
    return { status: 'on_track', label: 'On track', detail: 'All the work in it is done.' };
  }
  if (input.overdue) {
    return {
      status: 'behind',
      label: 'Behind',
      detail: `Past its end date with ${pts(remainingPoints)} still open.`,
    };
  }

  let latest: { remaining: number; ideal: number } | null = null;
  for (const point of burndown) {
    if (point.remaining !== null) {
      latest = { remaining: point.remaining, ideal: point.ideal };
    }
  }
  if (!latest || startPoints <= 0) {
    return { status: 'on_track', label: 'On track', detail: 'Just started: nothing to compare yet.' };
  }
  const gap = latest.remaining - latest.ideal;
  if (gap <= startPoints * ON_TRACK_SHARE) {
    return {
      status: 'on_track',
      label: 'On track',
      detail:
        gap <= 0
          ? `${pts(-gap)} ahead of the ideal line.`
          : `${pts(gap)} behind the ideal line, within normal day-to-day lag.`,
    };
  }
  return {
    status: gap <= startPoints * AT_RISK_SHARE ? 'at_risk' : 'behind',
    label: gap <= startPoints * AT_RISK_SHARE ? 'At risk' : 'Behind',
    detail: `${pts(gap)} more left than the ideal line for today.`,
  };
}
