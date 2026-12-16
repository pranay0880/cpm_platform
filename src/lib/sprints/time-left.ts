/**
 * "5 days left" for a sprint. Sprint dates are stored as midnight UTC of the chosen calendar day
 * (sprints/actions.ts), and the sprint runs to the end of its last day. Plain module.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
/** Days left at or below this are highlighted. */
const SOON_DAYS = 3;

export interface SprintTimeLeft {
  label: string;
  /** e.g. "Ends 30 Dec 2026", for the tooltip. */
  title: string;
  tone: 'neutral' | 'soon' | 'overdue' | 'done';
}

const endFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Today's calendar date in the company time zone, as midnight UTC (to compare with sprint dates). */
function todayAsUtcMidnight(now: Date, timeZone: string): number {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    now,
  );
  return Date.parse(`${ymd}T00:00:00Z`);
}

export function sprintTimeLeft(
  sprint: { state: 'planned' | 'active' | 'closed'; startDate: Date | null; endDate: Date | null },
  now: Date,
  timeZone: string,
): SprintTimeLeft | null {
  if (sprint.state === 'closed') {
    return { label: 'Completed', title: 'This sprint is completed', tone: 'done' };
  }
  if (sprint.state === 'planned') {
    return sprint.startDate
      ? { label: `Starts ${endFormat.format(sprint.startDate)}`, title: 'Not started yet', tone: 'neutral' }
      : { label: 'Not started', title: 'Not started yet', tone: 'neutral' };
  }
  if (!sprint.endDate) {
    return null;
  }
  const title = `Ends ${endFormat.format(sprint.endDate)}`;
  const days = Math.round((sprint.endDate.getTime() - todayAsUtcMidnight(now, timeZone)) / DAY_MS);
  if (days < 0) {
    const late = -days;
    return { label: `Overdue by ${late} ${late === 1 ? 'day' : 'days'}`, title, tone: 'overdue' };
  }
  if (days === 0) {
    return { label: 'Ends today', title, tone: 'soon' };
  }
  return { label: `${days} ${days === 1 ? 'day' : 'days'} left`, title, tone: days <= SOON_DAYS ? 'soon' : 'neutral' };
}
