import { io } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { getUserProfile } from '@/lib/services/profile';
import { ActivityLog, ProgressSummary } from '@/components/people/progress';
import { Panel } from '@/components/dashboard/panel';

/**
 * The signed-in person's 30-day progress graph and activity log (their own, so always visible to them).
 * Scrum Masters and Managers get only the activity log: their dashboards track sprints and projects, not their own tickets.
 */
export async function MyProgress() {
  const user = await requireUser();
  await io();
  const now = new Date();
  const profile = await getUserProfile(user.id, { includeActivity: true, now });
  if (!profile?.progress || !profile.activity) {
    return null;
  }
  const activityLog = (
    <ActivityLog
      now={now}
      activity={profile.activity}
      more={
        profile.activityHasMore ? { href: `/people/${profile.id}?activity=90`, label: 'Open full activity log' } : null
      }
    />
  );
  if (user.role === 'scrum_master' || user.role === 'manager') {
    return (
      <Panel id="my-activity" title="My activity">
        <div className="max-h-[32rem] overflow-y-auto pt-1">{activityLog}</div>
      </Panel>
    );
  }

  // Both cards share one row; the progress card sets the height and the activity log scrolls inside the rest.
  return (
    <div className="grid grid-cols-1 gap-6 lg:col-span-2 lg:grid-cols-2">
      <Panel id="my-progress" title="My progress (last 30 days)">
        <div className="px-5 pb-5 pt-1">
          <ProgressSummary progress={profile.progress} whose="your" />
        </div>
      </Panel>
      <Panel id="my-activity" title="My activity" className="flex flex-col" bodyClassName="relative flex-1 lg:min-h-0">
        <div className="max-h-[32rem] overflow-y-auto lg:absolute lg:inset-0 lg:max-h-none">{activityLog}</div>
      </Panel>
    </div>
  );
}
