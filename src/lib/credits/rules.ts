/**
 * Credit points: the rules, who earns them and their default values. Plain module (client and server).
 * Managers can change the values on the Credits page; changes apply to credits earned from then on.
 *
 * - `person` rules go to the ticket's assignee (or, for blockers, the person who resolved it).
 * - `team` and `project` rules go to the people who run the project: its Scrum Masters, or the Manager who
 *   completed the sprint or project when it has none (for projects, that Manager too).
 */
export type CreditScope = 'person' | 'team' | 'project';

export const CREDIT_RULE_IDS = [
  'story_point',
  'within_sprint',
  'ahead_of_deadline',
  'qa_pass',
  'critical_bug',
  'blocker_sla',
  'sprint_on_time',
  'zero_spillover',
  'sprint_goal',
  'retro_done',
  'planning_on_time',
  'project_within_deadline',
  'project_before_deadline',
  'milestones_achieved',
  'project_within_budget',
] as const;
export type CreditRuleId = (typeof CREDIT_RULE_IDS)[number];

export interface CreditRule {
  id: CreditRuleId;
  label: string;
  /** When it is earned, in plain words. */
  when: string;
  scope: CreditScope;
  defaultPoints: number;
  /** Points are multiplied by the ticket's story points. */
  perStoryPoint?: boolean;
  /** Shown but never awarded until the app records what it needs. */
  inactiveReason?: string;
}

export const CREDIT_RULES: readonly CreditRule[] = [
  {
    id: 'story_point',
    label: 'Complete a story point',
    when: 'For each story point of a ticket you close (moved to Done).',
    scope: 'person',
    defaultPoints: 1,
    perStoryPoint: true,
  },
  {
    id: 'within_sprint',
    label: 'Complete a ticket within its sprint',
    when: 'The ticket is closed while in the active sprint, on or before the sprint’s end date.',
    scope: 'person',
    defaultPoints: 2,
  },
  {
    id: 'ahead_of_deadline',
    label: 'Complete a ticket ahead of its due date',
    when: 'The ticket is closed before the day it is due.',
    scope: 'person',
    defaultPoints: 3,
  },
  {
    id: 'qa_pass',
    label: 'Ticket passes QA without reopening',
    when: 'When the sprint is completed, for each closed ticket that was never reopened.',
    scope: 'person',
    defaultPoints: 2,
  },
  {
    id: 'critical_bug',
    label: 'Resolve a critical bug',
    when: 'Closing a bug with Urgent priority.',
    scope: 'person',
    defaultPoints: 5,
  },
  {
    id: 'blocker_sla',
    label: 'Resolve a blocker within the SLA',
    when: 'Resolving someone else’s blocker within the agreed hours.',
    scope: 'person',
    defaultPoints: 3,
  },
  {
    id: 'sprint_on_time',
    label: 'Sprint completed on its scheduled date',
    when: 'The sprint is completed on or before its end date.',
    scope: 'team',
    defaultPoints: 10,
  },
  {
    id: 'zero_spillover',
    label: 'Zero spillover tickets',
    when: 'Every ticket in the sprint was done when it was completed.',
    scope: 'team',
    defaultPoints: 15,
  },
  {
    id: 'sprint_goal',
    label: 'Sprint goal achieved',
    when: 'The sprint had a goal, and it is marked achieved when completing the sprint.',
    scope: 'team',
    defaultPoints: 10,
  },
  {
    id: 'retro_done',
    label: 'Sprint retrospective completed',
    when: 'The retrospective is marked done when completing the sprint.',
    scope: 'team',
    defaultPoints: 5,
  },
  {
    id: 'planning_on_time',
    label: 'Sprint planning completed on time',
    when: 'The sprint is started on or before its planned start date.',
    scope: 'team',
    defaultPoints: 5,
  },
  {
    id: 'project_within_deadline',
    label: 'Project completed within its deadline',
    when: 'The project is completed on or before its deadline.',
    scope: 'project',
    defaultPoints: 30,
  },
  {
    id: 'project_before_deadline',
    label: 'Project delivered before its deadline',
    when: 'Extra, when the project is completed before the deadline day.',
    scope: 'project',
    defaultPoints: 20,
  },
  {
    id: 'milestones_achieved',
    label: 'All planned milestones achieved',
    when: 'When the project is completed, every release was released, each by its target date.',
    scope: 'project',
    defaultPoints: 25,
  },
  {
    id: 'project_within_budget',
    label: 'Project delivered within its approved budget',
    when: 'The project is completed within its approved budget.',
    scope: 'project',
    defaultPoints: 20,
    inactiveReason: 'Not active yet: Project Hub doesn’t record budgets.',
  },
];

export const CREDIT_RULE_BY_ID = new Map(CREDIT_RULES.map((rule) => [rule.id, rule]));

/** Rules earned by closing a ticket; taken back if the ticket is reopened. */
export const CLOSE_RULES: readonly CreditRuleId[] = [
  'story_point',
  'within_sprint',
  'ahead_of_deadline',
  'critical_bug',
];

export const DEFAULT_BLOCKER_SLA_HOURS = 24;
export const MAX_RULE_POINTS = 1000;
export const MAX_SLA_HOURS = 24 * 14;

export const SCOPE_LABELS: Record<CreditScope, string> = {
  person: 'You',
  team: 'Scrum Masters',
  project: 'Scrum Masters and Manager',
};
