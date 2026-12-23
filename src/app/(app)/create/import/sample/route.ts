import { getSessionUser } from '@/lib/auth/session';
import { canCreateWorkItem } from '@/lib/auth/permissions';
import { buildSampleWorkbook } from '@/lib/import/sample';
import { findImportProject, getSampleOptions } from '@/lib/services/import-tickets';

/** The sample Excel file for importing tickets: ?project=CPM. */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return new Response('Sign in to download the sample file.', { status: 401 });
  }
  if (!canCreateWorkItem()) {
    return new Response('You can’t create tickets.', { status: 403 });
  }
  const project = await findImportProject(new URL(request.url).searchParams.get('project') ?? '');
  if (!project) {
    return new Response('That project no longer exists.', { status: 404 });
  }
  const workbook = await buildSampleWorkbook(await getSampleOptions(project));
  return new Response(new Uint8Array(workbook), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="cadence-tickets-${project.projectCode}.xlsx"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
