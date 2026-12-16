/**
 * The sprint created automatically when one is completed ("Create the next sprint"). Plain module.
 */
import { DEFAULT_SPRINT_DAYS } from '@/lib/sprints/review';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Shortest and longest length copied from the completed sprint. */
const MIN_DAYS = 1;
const MAX_DAYS = 60;

/**
 * Name for the next sprint: a trailing number counts up ("R1 Sprint 1" → "R1 Sprint 2",
 * "sprint_skillcheck1" → "sprint_skillcheck2"); otherwise the default "R<release> Sprint <number>".
 */
export function nextSprintName(previousName: string, releaseNumber: number, number: number): string {
  const match = /^(.*?)(\d+)$/.exec(previousName.trim());
  return match ? `${match[1]}${Number(match[2]) + 1}` : `R${releaseNumber} Sprint ${number}`;
}

/**
 * Dates for the next sprint: from `today` (midnight UTC of the company's calendar day), as long as the
 * completed sprint was (14 days when it had no dates). Stored like other sprint dates: midnight UTC.
 */
export function nextSprintDates(
  previous: { startDate: Date | null; endDate: Date | null },
  today: Date,
): { startDate: Date; endDate: Date } {
  const days =
    previous.startDate && previous.endDate
      ? Math.round((previous.endDate.getTime() - previous.startDate.getTime()) / DAY_MS)
      : DEFAULT_SPRINT_DAYS;
  const length = Math.min(MAX_DAYS, Math.max(MIN_DAYS, days));
  return { startDate: today, endDate: new Date(today.getTime() + length * DAY_MS) };
}

/** Today's calendar date in the company time zone, as midnight UTC (how sprint dates are stored). */
export function companyToday(now: Date, timeZone: string): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    now,
  );
  return new Date(`${ymd}T00:00:00Z`);
}
