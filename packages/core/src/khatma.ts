/**
 * Khatma (0.7, Omar): read/review the whole Mushaf over a chosen number of days. Pure schedule; stored locally.
 * Progress is the count of pages read in order. Today's portion catches up on missed days, never beyond the end.
 */
import { addDaysToIsoDate } from './review';
export const KHATMA_PAGES = 604;
export const KHATMA_DAY_OPTIONS = [7, 10, 15, 30, 60] as const;
export interface Khatma { startDate: string; days: number; pagesRead: number; completedAt?: string }
const dayIndex = (start: string, today: string) => Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000);

export function startKhatma(today: string, days: number): Khatma {
  return { startDate: today, days: Math.max(1, Math.min(365, Math.floor(days))), pagesRead: 0 };
}
/** Pages that should have been read by the end of `today`. */
export function khatmaTarget(k: Khatma, today: string): number {
  const d = Math.max(0, dayIndex(k.startDate, today));
  return Math.min(KHATMA_PAGES, Math.ceil(KHATMA_PAGES * Math.min(d + 1, k.days) / k.days));
}
export interface KhatmaToday { from: number; to: number; behindDays: number; done: boolean; finished: boolean; lastDay: string; percent: number }
export function khatmaToday(k: Khatma, today: string): KhatmaToday {
  const target = khatmaTarget(k, today), perDay = KHATMA_PAGES / k.days;
  const missing = Math.max(0, target - k.pagesRead);
  return {
    from: Math.min(KHATMA_PAGES, k.pagesRead + 1), to: Math.max(k.pagesRead, target),
    behindDays: missing === 0 ? 0 : Math.max(0, Math.round(missing / perDay) - 1),
    done: missing === 0, finished: k.pagesRead >= KHATMA_PAGES,
    lastDay: addDaysToIsoDate(k.startDate, k.days - 1), percent: Math.round(100 * k.pagesRead / KHATMA_PAGES),
  };
}
/** Mark pages as read up to `page` (in order). Re-reading earlier pages never lowers progress. */
export function markKhatmaRead(k: Khatma, page: number, today: string): Khatma {
  const pagesRead = Math.max(k.pagesRead, Math.min(KHATMA_PAGES, Math.floor(page)));
  return { ...k, pagesRead, ...(pagesRead >= KHATMA_PAGES && !k.completedAt ? { completedAt: today } : {}) };
}
