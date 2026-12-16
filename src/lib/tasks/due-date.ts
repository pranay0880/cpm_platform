import { z } from 'zod';

/**
 * Ticket due dates are calendar days, stored like sprint dates: midnight UTC of the chosen day.
 * Plain module (client and server).
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "" → null, "2026-12-20" → that day at midnight UTC. Rejects impossible dates like 2026-02-30. */
export const dueDateValue = z
  .string()
  .trim()
  .refine((value) => {
    if (value === '') {
      return true;
    }
    if (!DAY.test(value)) {
      return false;
    }
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Enter a date, or leave it empty.')
  .transform((value) => (value ? new Date(`${value}T00:00:00Z`) : null));

/** The value an <input type="date"> expects: "2026-12-20", or "" for none. */
export function dueDateInputValue(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : '';
}

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** e.g. "20 Dec 2026". UTC, because the stored value is midnight UTC of the chosen day. */
export function formatDueDate(date: Date): string {
  return dayFormat.format(date);
}
