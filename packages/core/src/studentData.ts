/**
 * Firestore data contract for the student journey (mirrored by firestore.rules and its tests).
 *
 *   users/{uid}                     profile        { displayName, createdAt }
 *   users/{uid}/plan/active         plan           MemorizationPlan + updatedAt
 *   users/{uid}/pages/{page}        page progress  PageProgress + updatedAt      (page = "1".."604")
 *   users/{uid}/sessions/{autoId}   session log    create-only, immutable
 *   users/{uid}/days/{YYYY-MM-DD}   daily summary  { date, newDone, reviewDone, completed, updatedAt }
 *
 * Owner reads/writes own data; admin claim gets read-only visibility for test support.
 * No other access. Timestamps marked SERVER are set with serverTimestamp() by each SDK.
 */
import {
  buildDailyTasks, memorizePage, reviewPage,
  type DailyTasks, type MemorizationPlan, type PageProgress, type Rating,
} from './memorization';

export const SERVER = Symbol('serverTimestamp');
export type Server = typeof SERVER;

export const paths = {
  profile: (uid: string) => `users/${uid}`,
  plan: (uid: string) => `users/${uid}/plan/active`,
  pages: (uid: string) => `users/${uid}/pages`,
  page: (uid: string, page: number) => `users/${uid}/pages/${page}`,
  sessions: (uid: string) => `users/${uid}/sessions`,
  days: (uid: string) => `users/${uid}/days`,
  day: (uid: string, date: string) => `users/${uid}/days/${date}`,
};

export interface SessionRecord {
  date: string;
  kind: 'daily';
  newPages: number[];
  ratings: Record<string, Rating>;
  client: 'web' | 'android' | 'ios';
  createdAt: Server;
}
export interface DaySummary { date: string; newDone: number; reviewDone: number; completed: boolean; updatedAt: Server }

export interface SessionInput {
  /** Pages from today's newPages the student confirms as memorized. */
  memorized: number[];
  /** Ratings for review pages (recent + far). */
  ratings: Record<number, Rating>;
}

export interface SessionWrites {
  pages: (PageProgress & { updatedAt: Server })[];
  session: SessionRecord;
  day: DaySummary;
}

/**
 * Turns what the student did today into the exact documents to write in one batch.
 * Rejects anything not on today's task list, so a client cannot mark arbitrary pages.
 */
export function buildSessionWrites(
  plan: MemorizationPlan, progress: Record<number, PageProgress>, today: string,
  input: SessionInput, client: SessionRecord['client'], previousDay?: { newDone: number; reviewDone: number },
): SessionWrites {
  const tasks: DailyTasks = buildDailyTasks(plan, progress, today);
  const reviewable = new Set([...tasks.recentReview, ...tasks.farReview]);
  const allowedNew = new Set(tasks.newPages);
  for (const p of input.memorized) if (!allowedNew.has(p)) throw new Error(`Page ${p} is not a new page for today`);
  for (const k of Object.keys(input.ratings)) if (!reviewable.has(Number(k))) throw new Error(`Page ${k} is not due for review today`);
  if (!input.memorized.length && !Object.keys(input.ratings).length) throw new Error('Nothing to save');

  const pages: SessionWrites['pages'] = [];
  for (const p of input.memorized) pages.push({ ...memorizePage(plan, p, today), updatedAt: SERVER });
  for (const [k, rating] of Object.entries(input.ratings)) pages.push({ ...reviewPage(plan, progress[Number(k)], rating, today), updatedAt: SERVER });

  const newDone = (previousDay?.newDone ?? 0) + input.memorized.length;
  const reviewDone = (previousDay?.reviewDone ?? 0) + Object.keys(input.ratings).length;
  const allDone = tasks.newPages.every(p => input.memorized.includes(p)) && [...reviewable].every(p => p in input.ratings || String(p) in input.ratings);
  const ratingsOut: Record<string, Rating> = {};
  for (const [k, v] of Object.entries(input.ratings)) ratingsOut[String(k)] = v;
  return {
    pages,
    session: { date: today, kind: 'daily', newPages: [...input.memorized], ratings: ratingsOut, client, createdAt: SERVER },
    day: { date: today, newDone, reviewDone, completed: allDone, updatedAt: SERVER },
  };
}

/** Parse Firestore page docs into a progress map, dropping anything malformed. */
export function progressFromDocs(docs: Array<Record<string, unknown>>): Record<number, PageProgress> {
  const out: Record<number, PageProgress> = {};
  for (const d of docs) {
    const page = Number(d.page);
    if (!Number.isInteger(page) || page < 1 || page > 604) continue;
    out[page] = {
      page, stage: Number(d.stage) || 0, memorizedAt: String(d.memorizedAt), nextReview: String(d.nextReview),
      lastReviewed: String(d.lastReviewed), reviews: Number(d.reviews) || 0, lapses: Number(d.lapses) || 0,
    };
  }
  return out;
}

/** Strip a plan read from Firestore down to the known shape. */
export function planFromDoc(d: Record<string, unknown> | undefined): MemorizationPlan | null {
  if (!d || d.version !== 1) return null;
  const r = d.review as MemorizationPlan['review'];
  const s = d.scope as MemorizationPlan['scope'];
  return {
    version: 1, unit: 'page', scope: { fromPage: s.fromPage, toPage: s.toPage }, direction: d.direction as MemorizationPlan['direction'],
    newPagesPerDay: Number(d.newPagesPerDay), studyDays: (d.studyDays as number[]).map(Number), startDate: String(d.startDate),
    technique: String(d.technique), review: { recentDays: r.recentDays, farMethod: r.farMethod, intervalsDays: [...r.intervalsDays], cycleDays: r.cycleDays, maxReviewPerDay: r.maxReviewPerDay },
  };
}
