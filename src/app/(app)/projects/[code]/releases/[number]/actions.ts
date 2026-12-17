'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { canManageReleases } from '@/lib/auth/permissions';
import { getProjectRoles } from '@/lib/services/project-roles';
import { markReleaseReleased } from '@/lib/services/project-delivery';

export interface ReleaseActionState {
  error?: string;
  message?: string;
}

/** "Mark released" (a milestone delivered). Bound in the page: markReleased.bind(null, projectCode, releaseNumber). */
export async function markReleased(projectCode: string, releaseNumber: number): Promise<ReleaseActionState> {
  const user = await requireUser();
  const project = await getProjectRoles(projectCode);
  if (!project) {
    return { error: 'This project no longer exists.' };
  }
  if (!canManageReleases(user, project)) {
    return { error: 'Only a Manager or this project’s Scrum Master can mark a release as released.' };
  }
  try {
    const error = await markReleaseReleased({ projectId: project._id, releaseNumber, actorId: user.id });
    if (error) {
      return { error };
    }
  } catch (cause) {
    console.error('markReleased failed', cause);
    return { error: 'Something went wrong. Please try again.' };
  }
  refresh();
  return { message: 'Marked as released.' };
}
