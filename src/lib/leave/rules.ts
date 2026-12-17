/**
 * Leave entered in Project Hub: informational, for planning (no approval; formal leave stays in HR).
 * Plain module (client and server).
 */
export const LEAVE_TYPES = ['annual', 'sick', 'personal', 'half_day', 'other'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  annual: 'Annual leave',
  sick: 'Sick leave',
  personal: 'Personal leave',
  half_day: 'Half day',
  other: 'Other leave',
};

/** Longest single entry, so a typo in the year can't create months of leave. */
export const MAX_LEAVE_DAYS = 90;
export const MAX_LEAVE_NOTE = 200;
