/** The ticket import file: its columns and limits. Plain module: used by the page, the sample files and the checks. */
export const IMPORT_COLUMNS = [
  { key: 'type', header: 'Type', required: true, help: 'Story, Bug, Spike or Epic.', example: 'Story' },
  {
    key: 'title',
    header: 'Summary',
    required: true,
    help: 'A short title, 3 to 200 characters.',
    example: 'Add a password reset page',
  },
  { key: 'priority', header: 'Priority', required: true, help: 'Low, Medium, High or Urgent.', example: 'Medium' },
  {
    key: 'description',
    header: 'Description',
    required: false,
    help: 'What needs doing and why.',
    example: 'People who forget their password have no way back in.',
  },
  {
    key: 'acceptanceCriteria',
    header: 'Acceptance criteria',
    required: false,
    help: 'What must be true for the ticket to be accepted.',
    example: 'A reset link arrives by email within a minute.',
  },
  {
    key: 'assignee',
    header: 'Assignee',
    required: false,
    help: 'Pick from the list, or type an email, employee ID or full name. Empty means unassigned.',
    example: '',
  },
  {
    key: 'epic',
    header: 'Epic',
    required: false,
    help: 'An epic’s key (like P1-0002) or its exact summary, including an epic in this same file. Not for epics.',
    example: '',
  },
  {
    key: 'storyPoints',
    header: 'Story points',
    required: false,
    help: 'A whole number from 0 to 999. Not for epics.',
    example: '3',
  },
  {
    key: 'dueDate',
    header: 'Due date',
    required: false,
    help: 'Day first: 31/12/2026, 31 Dec 2026 or 2026-12-31.',
    example: '2026-12-31',
  },
  {
    key: 'labels',
    header: 'Labels',
    required: false,
    help: 'Up to 10, separated by commas.',
    example: 'login, security',
  },
] as const;

export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
export type ImportColumnKey = ImportColumn['key'];

export const IMPORT_SHEET = 'Tickets';
/** Tickets per file. They are saved together, so this keeps that save quick. */
export const MAX_IMPORT_ROWS = 200;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
/** "Summary *" and "summary" are the same column. */
export function normalizeHeader(text: string): string {
  return text.replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
