'use server';

import { requireUser } from '@/lib/auth/dal';
import { canCreateWorkItem } from '@/lib/auth/permissions';
import { formatBytes } from '@/lib/attachments/rules';
import { MAX_IMPORT_BYTES } from '@/lib/import/columns';
import { ImportFileError, readImportFile } from '@/lib/import/read-file';
import {
  checkImport,
  createImportedTickets,
  findImportProject,
  type ImportPreviewRow,
} from '@/lib/services/import-tickets';
import { companyToday } from '@/lib/sprints/next';

export type ImportResult =
  | { state: 'error'; error: string }
  | { state: 'checked'; rows: ImportPreviewRow[]; ignoredColumns: string[] }
  | { state: 'done'; count: number; firstCode: string; lastCode: string };

const APP_TIME_ZONE = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';

/**
 * Checks an import file (`file`, `projectCode`) and, with `confirm`, creates its tickets. The file is read and
 * checked again on confirm, so nothing relies on what the browser was shown. If anything stopped being valid in
 * between, the new problems come back and nothing is created.
 */
export async function importTickets(formData: FormData): Promise<ImportResult> {
  const user = await requireUser();
  if (!canCreateWorkItem()) {
    return { state: 'error', error: 'You can’t create tickets.' };
  }
  const file = formData.get('file');
  if (!(file instanceof File)) {
    return { state: 'error', error: 'Choose an Excel file.' };
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return { state: 'error', error: `That file is too large. Use at most ${formatBytes(MAX_IMPORT_BYTES)}.` };
  }
  try {
    const project = await findImportProject(String(formData.get('projectCode') ?? ''));
    if (!project) {
      return { state: 'error', error: 'That project no longer exists.' };
    }
    const { rows, ignoredColumns } = await readImportFile(Buffer.from(await file.arrayBuffer()));
    const { preview, tickets } = await checkImport(project, rows, companyToday(new Date(), APP_TIME_ZONE));
    if (formData.get('confirm') !== 'yes' || !tickets) {
      return { state: 'checked', rows: preview, ignoredColumns };
    }
    const codes = await createImportedTickets({ actorId: user.id, project, tickets });
    return { state: 'done', count: tickets.length, ...codes };
  } catch (cause) {
    if (cause instanceof ImportFileError) {
      return { state: 'error', error: cause.message };
    }
    console.error('importTickets failed', cause);
    return { state: 'error', error: 'Something went wrong. No tickets were created. Please try again.' };
  }
}
