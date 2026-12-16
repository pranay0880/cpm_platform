/** Plain module (client and server). */

/**
 * A status that means "waiting for review": the template's `in_review`, or any custom status
 * whose name mentions review. Work in review can't be carried into another sprint, so a sprint
 * can't be completed while anything in it is in review.
 */
export function isReviewStatus(status: { id: string; name: string; category: string }): boolean {
  return status.category !== 'done' && (status.id === 'in_review' || /\breview\b/i.test(status.name));
}

/** Default sprint length when "Start sprint" has no end date yet. */
export const DEFAULT_SPRINT_DAYS = 14;
