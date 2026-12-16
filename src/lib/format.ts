const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: process.env.APP_TIME_ZONE ?? DEFAULT_TIME_ZONE,
});

/** e.g. "08 Dec 2026, 17:12" in the company time zone (APP_TIME_ZONE). */
export function formatDateTime(date: Date): string {
  return dateTimeFormat.format(date);
}

/** "Pranay Dasari" → "PD" */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: process.env.APP_TIME_ZONE ?? DEFAULT_TIME_ZONE,
});

/** e.g. "08 Dec 2026" in the company time zone. */
export function formatDate(date: Date): string {
  return dateFormat.format(date);
}

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: process.env.APP_TIME_ZONE ?? DEFAULT_TIME_ZONE,
});

/** e.g. "17:12" in the company time zone. */
export function formatTime(date: Date): string {
  return timeFormat.format(date);
}
