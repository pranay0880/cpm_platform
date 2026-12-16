import 'server-only';
import nodemailer from 'nodemailer';

/**
 * Outgoing email over SMTP (docs/design.md §7.9). Settings, same names as AAPMOR's other internal apps:
 * SMTP_HOST, SMTP_PORT (465 = TLS from the start, otherwise STARTTLS), SMTP_MAIL, SMTP_PASSWORD, EMAIL_FROM.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function settings() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_MAIL?.trim();
  const pass = process.env.SMTP_PASSWORD;
  if (!host || !user || !pass) {
    return null;
  }
  const port = Number(process.env.SMTP_PORT) || 465;
  return { host, port, user, pass, from: process.env.EMAIL_FROM?.trim() || `Project Hub <${user}>` };
}

/** Whether SMTP is configured; without it no emails are sent and nothing else changes. */
export function emailConfigured(): boolean {
  return settings() !== null;
}

/**
 * Sends the emails one after another over a single connection. Returns how many were accepted.
 * Never throws: a failed email is logged and the rest still go out.
 */
export async function sendEmails(emails: OutgoingEmail[]): Promise<number> {
  const config = settings();
  if (!config || emails.length === 0) {
    return 0;
  }
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  let sent = 0;
  try {
    for (const email of emails) {
      try {
        await transport.sendMail({ from: config.from, ...email });
        sent += 1;
      } catch (cause) {
        // Never log the address book or message bodies; the subject is enough to trace it.
        console.error('Email failed', email.subject, cause instanceof Error ? cause.message : cause);
      }
    }
  } finally {
    transport.close();
  }
  return sent;
}
