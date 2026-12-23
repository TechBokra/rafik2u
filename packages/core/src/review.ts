/**
 * Spaced-review schedule shared across apps.
 * Intervals match the legacy prototype (QURAN_PAGE_REVIEW_INTERVAL_DAYS in
 * src/utils/quranPageUtils.ts). The pedagogy is a placeholder until reviewed
 * with teachers.
 */
export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

/** Add whole days to a YYYY-MM-DD date in UTC (no timezone drift). */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Invalid ISO date: ${isoDate}`);
  const t = Date.UTC(y, m - 1, d) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * Next review date after a successful review at `stage` (0-based).
 * Stages past the last interval keep the longest interval.
 */
export function nextReviewDate(lastReviewedIso: string, stage: number): { date: string; nextStage: number } {
  const s = Math.max(0, Math.floor(stage));
  const idx = Math.min(s, REVIEW_INTERVAL_DAYS.length - 1);
  return { date: addDaysToIsoDate(lastReviewedIso, REVIEW_INTERVAL_DAYS[idx]), nextStage: Math.min(s + 1, REVIEW_INTERVAL_DAYS.length - 1) };
}

/** A failed review resets the item to the first interval. */
export function resetReview(lastReviewedIso: string): { date: string; nextStage: number } {
  return { date: addDaysToIsoDate(lastReviewedIso, REVIEW_INTERVAL_DAYS[0]), nextStage: 0 };
}

export function isDue(dueIso: string, todayIso: string): boolean {
  return dueIso <= todayIso;
}
