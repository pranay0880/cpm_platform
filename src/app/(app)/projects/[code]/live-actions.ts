'use server';

import { requireUser } from '@/lib/auth/dal';
import { getAllProjectsVersion, getProjectVersion } from '@/lib/services/project-version';

/**
 * For open boards and backlogs: the change marker of one project, or of every project when
 * `projectCode` is null (the cross-project backlog). See getProjectVersion.
 */
export async function checkProjectVersion(projectCode: string | null): Promise<string | null> {
  await requireUser();
  if (projectCode === null) {
    return getAllProjectsVersion();
  }
  if (typeof projectCode !== 'string' || projectCode.length > 20) {
    return null;
  }
  return getProjectVersion(projectCode);
}
