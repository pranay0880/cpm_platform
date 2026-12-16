/**
 * Microsoft hosts that Teams webhooks live on. Only these are accepted, so the server never posts to an
 * arbitrary address someone pastes in.
 * - Teams Workflows (Power Automate): *.api.powerplatform.com, *.logic.azure.com
 * - Older Office 365 connectors, being retired by Microsoft: *.webhook.office.com
 */
const ALLOWED_HOST_SUFFIXES = ['.api.powerplatform.com', '.logic.azure.com', '.webhook.office.com'];
const MAX_LENGTH = 2048;

export type WebhookCheck = { ok: true; url: string; host: string } | { ok: false; error: string };

export function checkWebhookUrl(raw: string): WebhookCheck {
  const value = raw.trim();
  if (!value) {
    return { ok: false, error: 'Paste the webhook URL from the channel’s workflow.' };
  }
  if (value.length > MAX_LENGTH) {
    return { ok: false, error: 'That URL is too long to be a Teams webhook.' };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'That is not a valid URL.' };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, error: 'The webhook URL must start with https://.' };
  }
  if (url.username || url.password || (url.port && url.port !== '443')) {
    return { ok: false, error: 'That does not look like a Teams webhook URL.' };
  }
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return {
      ok: false,
      error:
        'That is not a Microsoft Teams webhook. Copy the URL from the channel’s “Send webhook alerts to a channel” workflow.',
    };
  }
  return { ok: true, url: url.toString(), host };
}
