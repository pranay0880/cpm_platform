/** MongoDB collection names. Plain module so scripts/*.mts can import it. */
export const COLLECTIONS = {
  // People, in AuthX's format (imported from AuthX_Prod.users). Read-only for the app.
  users: 'users',
  // App-only settings (avatar) keyed by EmpId.
  userSettings: 'userSettings',
  sessions: 'sessions',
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
} as const;
