/**
 * Task vocabulary shared by the app and scripts/*.mts (plain module, no `server-only`).
 * See docs/design.md §4–5.
 */
export const TASK_TYPES = ['story', 'spike', 'bug', 'task', 'subtask', 'epic'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  story: 'Story',
  spike: 'Spike',
  bug: 'Bug',
  task: 'Task',
  subtask: 'Sub-task',
  epic: 'Epic',
};

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

/** Higher sorts first. */
export const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 3,
  high: 2,
  medium: 1,
  low: 0,
};

export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const PROJECT_TEMPLATES = ['scrum', 'kanban', 'simple'] as const;
export type ProjectTemplate = (typeof PROJECT_TEMPLATES)[number];
