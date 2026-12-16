/** Builds the message a Teams Workflows webhook posts to a channel: one Adaptive Card. Plain module. */

export interface ChannelCard {
  /** e.g. "CPM · AAPMOR Project Hub". */
  context: string;
  /** e.g. "Pranay Dasari moved P1-0004 to Done". */
  headline: string;
  /** e.g. the ticket title. */
  title?: string | null;
  facts?: { title: string; value: string }[];
  /** Quoted text, e.g. the start of a comment. */
  quote?: string | null;
  /** Absolute link for the "Open in Project Hub" button; no button without one. */
  url?: string | null;
}

/** Adaptive Card text treats a few characters as Markdown; user text is shown as typed. */
function plain(text: string): string {
  return text.replace(/([\\*_~`\[\]#>])/g, '\\$1');
}

export function buildChannelMessage(card: ChannelCard) {
  const body: unknown[] = [
    { type: 'TextBlock', text: plain(card.context), size: 'Small', isSubtle: true, wrap: true, spacing: 'None' },
    { type: 'TextBlock', text: plain(card.headline), weight: 'Bolder', size: 'Medium', wrap: true, spacing: 'Small' },
  ];
  if (card.title) {
    body.push({ type: 'TextBlock', text: plain(card.title), wrap: true, spacing: 'Small' });
  }
  if (card.facts && card.facts.length > 0) {
    body.push({
      type: 'FactSet',
      spacing: 'Medium',
      facts: card.facts.map((fact) => ({ title: plain(fact.title), value: plain(fact.value) })),
    });
  }
  if (card.quote) {
    body.push({
      type: 'Container',
      style: 'emphasis',
      spacing: 'Medium',
      items: [{ type: 'TextBlock', text: plain(card.quote), wrap: true, isSubtle: true }],
    });
  }
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          msteams: { width: 'Full' },
          body,
          ...(card.url ? { actions: [{ type: 'Action.OpenUrl', title: 'Open in Project Hub', url: card.url }] } : {}),
        },
      },
    ],
  };
}
