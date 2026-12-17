/** Subject and body of a notification email. Plain module (no server-only imports) so it can be tested. */
import type { NotificationType } from '@/lib/db/types';

export interface NotificationEmailInput {
  type: NotificationType;
  /** e.g. "CPM"; null for notifications without a project. */
  projectCode: string | null;
  actorName: string | null;
  recipientName: string;
  /** e.g. "P1-0004 Board columns overflow". */
  subject: string | null;
  detail: string | null;
  excerpt: string | null;
  /** Absolute link to the item, or null when the app address is unknown. */
  url: string | null;
  /** Absolute link to the recipient's profile, where emails can be turned off. */
  settingsUrl: string | null;
}

/** The notification types that are also emailed (the rest stay in the bell). */
export const EMAILED_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>([
  'assigned',
  'mention',
  'approval_needed',
  'rejected',
  'ready_to_close',
  'due_soon',
  'overdue',
]);

function lines(input: NotificationEmailInput): { title: string; summary: string } {
  const item = input.subject ?? 'an item';
  const actor = input.actorName ?? 'Someone';
  switch (input.type) {
    case 'assigned':
      return { title: `Assigned to you: ${item}`, summary: `${actor} assigned this to you.` };
    case 'mention':
      return { title: `${actor} mentioned you on ${item}`, summary: `${actor} mentioned you in a comment.` };
    case 'approval_needed':
      return {
        title: `Needs your approval: ${item}`,
        summary: `${actor} moved this to ${input.detail ?? 'a status'}, which needs approval by a Manager or the project's Scrum Master.`,
      };
    case 'approved':
      return {
        title: `Approved: ${item}`,
        summary: `${actor} approved this${input.detail ? ` and moved it to ${input.detail}` : ''}.`,
      };
    case 'rejected':
      return {
        title: `Rejected: ${item}`,
        summary: `${actor} rejected this${input.detail ? ` and sent it back to ${input.detail}` : ''}. Their reason is below.`,
      };
    case 'ready_to_close':
      return {
        title: `Ready to close: ${item}`,
        summary: 'All its sub-tasks are done. Check it and move it to Done.',
      };
    case 'due_soon':
      return { title: `Due ${input.detail ?? 'soon'}: ${item}`, summary: `This is due ${input.detail ?? 'soon'}.` };
    case 'overdue':
      return {
        title: `Overdue: ${item}`,
        summary: `This was due ${input.detail ?? 'earlier'} and isn't done yet.`,
      };
    default:
      return { title: item, summary: '' };
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function buildNotificationEmail(input: NotificationEmailInput): { subject: string; text: string; html: string } {
  const { title, summary } = lines(input);
  const prefix = input.projectCode ? `[${input.projectCode}] ` : '';
  const subject = `${prefix}${title}`.replace(/\s+/g, ' ').slice(0, 200);

  const text = [
    `Hi ${input.recipientName},`,
    '',
    summary,
    input.subject ? `\n${input.subject}` : '',
    input.excerpt ? `\n"${input.excerpt}"` : '',
    input.url ? `\nOpen in Project Hub: ${input.url}` : '',
    '',
    '—',
    'AAPMOR Project Hub',
    input.settingsUrl ? `Turn these emails off on your profile: ${input.settingsUrl}` : '',
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en"><body style="margin:0;padding:24px;background:#f4f4f5;font-family:Segoe UI,Arial,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px">
<tr><td style="padding:24px">
<p style="margin:0 0 4px;font-size:12px;color:#52525b">${escapeHtml(input.projectCode ? `${input.projectCode} · Project Hub` : 'Project Hub')}</p>
<p style="margin:0 0 16px;font-size:14px">Hi ${escapeHtml(input.recipientName)},</p>
<p style="margin:0 0 12px;font-size:14px">${escapeHtml(summary)}</p>
${input.subject ? `<p style="margin:0 0 12px;font-size:16px;font-weight:600">${escapeHtml(input.subject)}</p>` : ''}
${
  input.excerpt
    ? `<p style="margin:0 0 16px;padding:10px 12px;background:#f4f4f5;border-left:3px solid #a1a1aa;font-size:14px;color:#3f3f46">${escapeHtml(input.excerpt)}</p>`
    : ''
}
${
  input.url
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(input.url)}" style="display:inline-block;padding:10px 16px;background:#5b4ce0;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:600">Open in Project Hub</a></p>`
    : ''
}
</td></tr>
<tr><td style="padding:12px 24px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a">
AAPMOR Project Hub${
    input.settingsUrl
      ? ` · <a href="${escapeHtml(input.settingsUrl)}" style="color:#71717a">Turn these emails off on your profile</a>`
      : ''
  }
</td></tr>
</table>
</body></html>`;

  return { subject, text, html };
}
