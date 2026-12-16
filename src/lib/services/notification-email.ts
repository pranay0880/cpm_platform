import 'server-only';
import { after } from 'next/server';
import { getDb } from '@/lib/db/mongo';
import { COLLECTIONS } from '@/lib/db/collections';
import type { NotificationDoc, ProjectDoc, UserSettingsDoc } from '@/lib/db/types';
import { findPeople } from '@/lib/authx/directory';
import { appUrl } from '@/lib/app-url';
import { emailConfigured, sendEmails } from '@/lib/email/mailer';
import { buildNotificationEmail, EMAILED_TYPES } from '@/lib/email/notification-template';

/**
 * Emails the important notifications (EMAILED_TYPES) to their recipients, unless they turned emails off.
 * Runs after the response (next/server after()) and never throws: email must not slow down or fail
 * the change that caused it. docs/design.md §7.9.
 */
export function emailNotifications(docs: NotificationDoc[]): void {
  const wanted = docs.filter((doc) => EMAILED_TYPES.has(doc.type));
  if (wanted.length === 0 || !emailConfigured()) {
    return;
  }
  const run = () => deliver(wanted).catch((cause) => console.error('emailNotifications failed', cause));
  try {
    after(run);
  } catch {
    // Outside a request: send now.
    void run();
  }
}

async function deliver(docs: NotificationDoc[]): Promise<void> {
  const db = await getDb();
  const recipientIds = [...new Set(docs.map((doc) => doc.recipientId))];
  const optedOut = new Set(
    (
      await db
        .collection<UserSettingsDoc>(COLLECTIONS.userSettings)
        .find({ _id: { $in: recipientIds }, emailNotifications: false }, { projection: { _id: 1 } })
        .toArray()
    ).map((doc) => doc._id),
  );
  const toSend = docs.filter((doc) => !optedOut.has(doc.recipientId));
  if (toSend.length === 0) {
    return;
  }
  const [people, projects, base] = await Promise.all([
    findPeople([...toSend.map((doc) => doc.recipientId), ...toSend.map((doc) => doc.actorId)]),
    db
      .collection<ProjectDoc>(COLLECTIONS.projects)
      .find(
        { _id: { $in: toSend.flatMap((doc) => (doc.projectId ? [doc.projectId] : [])) } },
        { projection: { projectCode: 1 } },
      )
      .toArray(),
    appUrl(),
  ]);
  const codes = new Map(projects.map((project) => [project._id.toHexString(), project.projectCode]));

  const emails = toSend.flatMap((doc) => {
    const recipient = people.get(doc.recipientId);
    if (!recipient?.email) {
      return [];
    }
    const content = buildNotificationEmail({
      type: doc.type,
      projectCode: doc.projectId ? (codes.get(doc.projectId.toHexString()) ?? null) : null,
      actorName: doc.actorId ? (people.get(doc.actorId)?.name ?? null) : null,
      recipientName: recipient.name.split(' ')[0] || recipient.name,
      subject: doc.subject,
      detail: doc.detail,
      excerpt: doc.excerpt,
      url: base ? `${base}${doc.href}` : null,
      settingsUrl: base ? `${base}/profile` : null,
    });
    return [{ to: recipient.email, ...content }];
  });
  await sendEmails(emails);
}

/** Whether the person gets notification emails (on unless they turned it off). */
export async function emailNotificationsOn(userId: string): Promise<boolean> {
  const settings = await (
    await getDb()
  )
    .collection<UserSettingsDoc>(COLLECTIONS.userSettings)
    .findOne({ _id: userId }, { projection: { emailNotifications: 1 } });
  return settings?.emailNotifications !== false;
}

export async function setEmailNotificationsOn(userId: string, on: boolean): Promise<void> {
  await (
    await getDb()
  )
    .collection<UserSettingsDoc>(COLLECTIONS.userSettings)
    .updateOne({ _id: userId }, { $set: { emailNotifications: on, updatedAt: new Date() } }, { upsert: true });
}
