import type { ProjectStatus } from '@/lib/db/types';
import type { ProjectTemplate } from '@/lib/tasks/constants';

/**
 * counters._id that numbers projects (1 → keys "P1-…"). The demo seed created project 1 with it;
 * the earlier build's `project` and `task` counters are separate sequences.
 */
export const PROJECT_NUMBER_COUNTER_ID = 'cpmProjectNumber';

/** 2–10 capital letters or digits, starting with a letter (e.g. CPM, HR2). */
export const PROJECT_CODE_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

export const TEMPLATE_LABELS: Record<ProjectTemplate, string> = {
  scrum: 'Scrum (sprints and releases)',
  kanban: 'Kanban (continuous flow)',
  simple: 'Simple list',
};

const status = (id: string, name: string, category: ProjectStatus['category'], order: number): ProjectStatus => ({
  id,
  name,
  category,
  order,
  requiresApproval: false,
});

/** Starting workflow for a new project; Scrum Masters can change it later in project settings. */
export const DEFAULT_STATUSES: Record<ProjectTemplate, ProjectStatus[]> = {
  scrum: [
    status('todo', 'To Do', 'todo', 0),
    status('ready', 'Ready', 'todo', 1),
    status('in_progress', 'In Progress', 'in_progress', 2),
    status('in_review', 'In Review', 'in_progress', 3),
    status('done', 'Done', 'done', 4),
  ],
  kanban: [
    status('todo', 'To Do', 'todo', 0),
    status('in_progress', 'In Progress', 'in_progress', 1),
    status('in_review', 'In Review', 'in_progress', 2),
    status('done', 'Done', 'done', 3),
  ],
  simple: [
    status('todo', 'To Do', 'todo', 0),
    status('in_progress', 'In Progress', 'in_progress', 1),
    status('done', 'Done', 'done', 2),
  ],
};
