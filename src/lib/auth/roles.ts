/**
 * Platform roles and auth constants.
 * Plain module (no `server-only`) so scripts can import it too. Roles come from AuthX access (src/lib/authx/roles.ts).
 * Manager is the top role — there is no Super Admin (see docs/design.md §2).
 */
export const USER_ROLES = ['manager', 'scrum_master', 'team_lead', 'employee'] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  manager: 'Manager',
  scrum_master: 'Scrum Master',
  team_lead: 'Team Lead',
  employee: 'Employee',
};

/** Holds a random session token; its hash is in the sessions collection. */
export const SESSION_COOKIE_NAME = 'pmp_session';
export const SESSION_TTL_HOURS = 12;
