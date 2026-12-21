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

/**
 * Access levels an Admin gives on the Access page. Admin is a Manager who can also manage access;
 * every other level is the role of the same name. Plain data so the UI and scripts share it.
 */
export const ACCESS_LEVELS = ['admin', 'manager', 'scrum_master', 'team_lead', 'employee'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  admin: 'Admin',
  ...ROLE_LABELS,
};

/** The role an access level works as (Admin works as a Manager). */
export function roleOfLevel(level: AccessLevel): UserRole {
  return level === 'admin' ? 'manager' : level;
}

/** Holds a random session token; its hash is in the sessions collection. */
export const SESSION_COOKIE_NAME = 'pmp_session';
export const SESSION_TTL_HOURS = 12;
