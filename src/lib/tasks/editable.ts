import { PERSON_ID_PATTERN } from '@/lib/people/person-id';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { TASK_PRIORITIES } from '@/lib/tasks/constants';
import { dueDateValue } from '@/lib/tasks/due-date';

/** Task fields that can be edited from the task page, one at a time. */
export const EDITABLE_FIELDS = [
  'title',
  'type',
  'priority',
  'assigneeId',
  'storyPoints',
  'epicId',
  'labels',
  'description',
  'acceptanceCriteria',
  'dueDate',
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

/** Types a work item can switch between. Epics and sub-tasks keep their type. */
export const SWITCHABLE_TYPES = ['story', 'bug', 'spike', 'task'] as const;

export const MAX_LABELS = 10;
const MAX_TEXT_LENGTH = 10000;

const optionalId = (message: string) =>
  z
    .string()
    .trim()
    .refine((value) => value === '' || ObjectId.isValid(value), message)
    .transform((value) => (value ? new ObjectId(value) : null));

/** A person is an AuthX EmpId; empty means nobody. */
const optionalPersonId = (message: string) =>
  z
    .string()
    .trim()
    .refine((value) => value === '' || PERSON_ID_PATTERN.test(value), message)
    .transform((value) => value || null);

/** Validates the `value` sent for each field and converts it to what is stored. */
export const EDIT_VALUE = {
  title: z.string().trim().min(3, 'Enter a summary of at least 3 characters.').max(200, 'Use at most 200 characters.'),
  type: z.enum(SWITCHABLE_TYPES, { message: 'Choose a type.' }),
  priority: z.enum(TASK_PRIORITIES, { message: 'Choose a priority.' }),
  assigneeId: optionalPersonId('Choose a person from the list.'),
  storyPoints: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || /^\d{1,3}$/.test(value),
      'Enter a whole number from 0 to 999, or leave it empty.',
    )
    .transform((value) => (value === '' ? null : Number(value))),
  epicId: optionalId('Choose an epic from the list.'),
  labels: z
    .string()
    .transform((value) => [
      ...new Set(
        value
          .split(',')
          .map((label) => label.trim())
          .filter(Boolean),
      ),
    ])
    .refine((labels) => labels.length <= MAX_LABELS, `Use at most ${MAX_LABELS} labels.`)
    .refine((labels) => labels.every((label) => label.length <= 30), 'Keep each label to 30 characters.'),
  description: z.string().trim().max(MAX_TEXT_LENGTH, `Use at most ${MAX_TEXT_LENGTH} characters.`),
  acceptanceCriteria: z.string().trim().max(MAX_TEXT_LENGTH, `Use at most ${MAX_TEXT_LENGTH} characters.`),
  dueDate: dueDateValue,
} satisfies Record<EditableField, z.ZodType>;
