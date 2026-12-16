/** How long each round of voting stays open before the cards are turned over automatically. */
export const POKER_VOTE_SECONDS = 120;

/** The deck: Fibonacci story points, "?" (no idea) and a coffee break. */
export const POKER_CARDS = ['1', '2', '3', '5', '8', '13', '21', '?', 'coffee'] as const;
export type PokerCard = (typeof POKER_CARDS)[number];

const NUMERIC = POKER_CARDS.filter((card) => /^\d+$/.test(card)).map(Number);

export function isPokerCard(value: unknown): value is PokerCard {
  return typeof value === 'string' && (POKER_CARDS as readonly string[]).includes(value);
}

/** How a card reads on screen and to a screen reader. */
export function cardLabel(card: string): string {
  return card === 'coffee' ? '☕' : card;
}
export function cardName(card: string): string {
  if (card === 'coffee') {
    return 'Coffee break';
  }
  return card === '?' ? 'Not sure' : `${card} points`;
}

export interface VoteSummary {
  /** Numeric votes only ("?" and coffee are left out). */
  count: number;
  average: number | null;
  min: number | null;
  max: number | null;
  /** The most common numeric vote; the higher one on a tie. */
  mode: number | null;
  /** The card nearest the average (the higher one on a tie): the default to accept. */
  suggested: number | null;
  /** Votes three or more cards apart (e.g. 2 and 13): worth talking before accepting. */
  wideSpread: boolean;
  unsure: number;
  coffee: number;
}

export function summarizeVotes(values: readonly string[]): VoteSummary {
  const numbers = values.filter((value) => /^\d+$/.test(value)).map(Number);
  const unsure = values.filter((value) => value === '?').length;
  const coffee = values.filter((value) => value === 'coffee').length;
  if (numbers.length === 0) {
    return {
      count: 0,
      average: null,
      min: null,
      max: null,
      mode: null,
      suggested: null,
      wideSpread: false,
      unsure,
      coffee,
    };
  }
  const average = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const counts = new Map<number, number>();
  for (const value of numbers) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const mode = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
  const suggested = NUMERIC.reduce((best, card) =>
    Math.abs(card - average) < Math.abs(best - average) ||
    (Math.abs(card - average) === Math.abs(best - average) && card > best)
      ? card
      : best,
  );
  const wideSpread = NUMERIC.indexOf(max) - NUMERIC.indexOf(min) >= 3;
  return {
    count: numbers.length,
    average: Math.round(average * 10) / 10,
    min,
    max,
    mode,
    suggested,
    wideSpread,
    unsure,
    coffee,
  };
}
