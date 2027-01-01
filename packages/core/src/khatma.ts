/**
 * Khatma (0.7, Omar): read/review the whole Mushaf over a chosen number of days. Pure schedule; stored locally.
 * Progress is the count of pages read in order. Today's portion catches up on missed days, never beyond the end.
 */
import { addDaysToIsoDate } from './review';
export const KHATMA_PAGES = 604;
export const KHATMA_DAY_OPTIONS = [7, 10, 15, 30, 60] as const;
/** `dayStart`: pages read when the day began, so reading today never shrinks today's portion (Mahyay lesson). */
export interface Khatma { startDate: string; days: number; pagesRead: number; completedAt?: string; dayStart?: { date: string; pagesRead: number } }
const dayIndex = (start: string, today: string) => Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000);

export function startKhatma(today: string, days: number): Khatma {
  return { startDate: today, days: Math.max(1, Math.min(365, Math.floor(days))), pagesRead: 0 };
}
/** Pages that should have been read by the end of `today`. */
export function khatmaTarget(k: Khatma, today: string): number {
  const d = Math.max(0, dayIndex(k.startDate, today));
  return Math.min(KHATMA_PAGES, Math.ceil(KHATMA_PAGES * Math.min(d + 1, k.days) / k.days));
}
export interface KhatmaToday { from: number; to: number; done: boolean; finished: boolean; lastDay: string; percent: number; daysLeft: number; perPrayer: [number, number][] }
/**
 * Today's portion = pages left ÷ days left (including today), rounded up, so any delay spreads over the remaining
 * days instead of piling onto one. Measured from the pages read when today began. After the last day, the rest is due.
 */
export function khatmaToday(k: Khatma, today: string): KhatmaToday {
  const base = k.dayStart?.date === today ? k.dayStart.pagesRead : k.pagesRead;
  const daysLeft = Math.max(1, k.days - Math.max(0, dayIndex(k.startDate, today)));
  const to = Math.min(KHATMA_PAGES, base + Math.ceil((KHATMA_PAGES - base) / daysLeft));
  const from = Math.min(KHATMA_PAGES, k.pagesRead + 1);
  // The remaining part of today's portion split over the five prayers (contiguous page ranges; some may be empty).
  const left = Math.max(0, to - k.pagesRead), perPrayer: [number, number][] = [];
  for (let i = 0, p = k.pagesRead; i < 5; i++) { const n = Math.ceil((left - (p - k.pagesRead)) / (5 - i)); perPrayer.push(n > 0 ? [p + 1, p + n] : [0, 0]); p += Math.max(0, n); }
  return { from, to: Math.max(k.pagesRead, to), done: k.pagesRead >= to, finished: k.pagesRead >= KHATMA_PAGES,
    lastDay: addDaysToIsoDate(k.startDate, k.days - 1), percent: Math.round(100 * k.pagesRead / KHATMA_PAGES), daysLeft, perPrayer };
}
/** Mark pages as read up to `page` (in order). Re-reading earlier pages never lowers progress. */
export function markKhatmaRead(k: Khatma, page: number, today: string): Khatma {
  const pagesRead = Math.max(k.pagesRead, Math.min(KHATMA_PAGES, Math.floor(page)));
  const dayStart = k.dayStart?.date === today ? k.dayStart : { date: today, pagesRead: k.pagesRead };
  return { ...k, pagesRead, dayStart, ...(pagesRead >= KHATMA_PAGES && !k.completedAt ? { completedAt: today } : {}) };
}
/** «عدّل الخطة» (Omar 0.7): change the number of days, keeping the start date and the pages read.
 *  The plan never ends before today. */
export function editKhatmaDays(k: Khatma, days: number, today: string): Khatma {
  const minDays = Math.max(1, dayIndex(k.startDate, today) + 1);
  return { ...k, days: Math.max(minDays, Math.min(365, Math.floor(days))) };
}
