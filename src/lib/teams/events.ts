/** Project events that can be posted to the project's Microsoft Teams channel. Plain module: the settings form uses it. */
export const TEAMS_EVENTS = [
  { key: 'created', label: 'Ticket created', hint: 'Epics, stories, bugs, spikes and tasks', defaultOn: true },
  { key: 'done', label: 'Ticket moved to Done', hint: 'Any Done-category status', defaultOn: true },
  { key: 'status', label: 'Other status changes', hint: 'e.g. To Do → In Progress', defaultOn: false },
  { key: 'assigned', label: 'Assignee changed', hint: 'Including “Assign to me”', defaultOn: false },
  { key: 'comment', label: 'New comments', hint: 'With the first lines of the comment', defaultOn: false },
  { key: 'sprint', label: 'Sprint started or completed', hint: 'With dates and what was done', defaultOn: true },
  { key: 'poker', label: 'Planning poker started', hint: 'With a link to join', defaultOn: true },
  {
    key: 'leave',
    label: 'Leave added or removed',
    hint: 'For people with work in the project, with their tickets due meanwhile',
    defaultOn: true,
  },
] as const;

export type TeamsEventKey = (typeof TEAMS_EVENTS)[number]['key'];

export const TEAMS_EVENT_KEYS = TEAMS_EVENTS.map((event) => event.key) as TeamsEventKey[];

export const DEFAULT_TEAMS_EVENTS = TEAMS_EVENTS.filter((event) => event.defaultOn).map(
  (event) => event.key,
) as TeamsEventKey[];

export function isTeamsEventKey(value: string): value is TeamsEventKey {
  return (TEAMS_EVENT_KEYS as string[]).includes(value);
}
