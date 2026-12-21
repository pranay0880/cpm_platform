import type { AccessLevel, UserRole } from '@/lib/auth/roles';

/** Cadence's project code in AuthX. Access entries look like "AAP-SPM-MGR". */
const DEFAULT_PROJECT_CODE = 'AAP-SPM';

/** This app's AuthX project code: AUTHX_PROJECT_CODE when set, otherwise AAP-SPM. */
export function authxProjectCode(): string {
  return process.env.AUTHX_PROJECT_CODE?.trim() || DEFAULT_PROJECT_CODE;
}

/** AuthX access role (the part after "<code>-") → platform role. Create these roles on the AuthX project. */
export const ROLE_BY_ACCESS: Record<string, UserRole> = {
  ADMIN: 'manager',
  MGR: 'manager',
  SM: 'scrum_master',
  LEAD: 'team_lead',
  USER: 'employee',
};
const RANK: Record<UserRole, number> = { manager: 3, scrum_master: 2, team_lead: 1, employee: 0 };

/** The highest access level the user's AuthX codes give (ADMIN → admin), or null with no Cadence code. */
export function levelFromAccess(access: readonly string[] | null | undefined): AccessLevel | null {
  const prefix = `${authxProjectCode()}-`;
  if ((access ?? []).includes(`${prefix}ADMIN`)) {
    return 'admin';
  }
  return roleFromAccess(access);
}

/** The highest platform role the user's Cadence access grants, or null when they have no access to this app. */
export function roleFromAccess(access: readonly string[] | null | undefined): UserRole | null {
  const prefix = `${authxProjectCode()}-`;
  let best: UserRole | null = null;
  for (const entry of access ?? []) {
    if (!entry.startsWith(prefix)) {
      continue;
    }
    const role = ROLE_BY_ACCESS[entry.slice(prefix.length)];
    if (role && (best === null || RANK[role] > RANK[best])) {
      best = role;
    }
  }
  return best;
}
