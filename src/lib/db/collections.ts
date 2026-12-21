/** MongoDB collection names. Plain module so scripts/*.mts can import it. */
export const COLLECTIONS = {
  // People, in AuthX's format (imported from AuthX_Prod.users). Read-only for the app.
  users: 'users',
  // App-only settings (avatar) keyed by EmpId.
  userSettings: 'userSettings',
  sessions: 'sessions',
  // AuthX sign-in tokens already used (SHA-256 only), so a token copied from a URL can't start a second session.
  authxUsedTokens: 'authx_used_tokens',
  projects: 'projects',
  tasks: 'tasks',
  comments: 'comments',
  releases: 'releases',
  sprints: 'sprints',
  // New audit log; the earlier build's 'activityLogs' collection is left untouched.
  activity: 'activity',
  // In-app notifications, one per recipient per event (src/lib/services/notifications.ts).
  notifications: 'notifications',
  // Planning poker sessions: items to estimate, votes and results.
  pokerSessions: 'poker_sessions',
  // One per project that posts to a Microsoft Teams channel; the webhook URL is encrypted (src/lib/services/teams.ts).
  teamsChannels: 'teams_channels',
  // Credit points earned (src/lib/services/credits.ts).
  credits: 'credits',
  // App-wide settings, one document per area (e.g. _id "credits": rule values).
  settings: 'settings',
  // Leave entered in Cadence, shown on the calendar (src/lib/services/leave.ts).
  leaves: 'leaves',
  // Cadence access given on the Access page, one document per person (_id = EmpId). Overrides AuthX codes.
  access: 'access',
  // Every access change: who, from what, to what, by whom.
  accessHistory: 'accessHistory',
} as const;
