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
  buildDailyTasks, isDayComplete, memorizePage, reviewPage,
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

/** Every progress record written by a student is self-reported. Teacher assessment is a separate collection (RAFIQ-06). */
export const SELF_ASSESSMENT = 'self' as const;

export interface SessionRecord {
  date: string;
  kind: 'daily';
  newPages: number[];
  ratings: Record<string, Rating>;
  client: 'web' | 'android' | 'ios';
  assessment: typeof SELF_ASSESSMENT;
  createdAt: Server;
}
export interface DaySummary { date: string; newDone: number; reviewDone: number; completed: boolean; lastSessionId: string; updatedAt: Server }
export type PageWrite = PageProgress & { lastSessionId: string | null; updatedAt: Server };

export interface SessionInput {
  /** Pages from today's newPages the student confirms as memorized. */
  memorized: number[];
  /** Self-ratings for review pages (recent + far). */
  ratings: Record<number, Rating>;
}

export interface SessionWrites {
  sessionId: string;
  pages: PageWrite[];
  session: SessionRecord;
  day: DaySummary;
}

/** Client-generated idempotency key: a retried or double-tapped save reuses it and is written at most once. */
export function newSessionId(now = Date.now(), rand: () => number = Math.random): string {
  const r = Array.from({ length: 12 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(rand() * 36)]).join('');
  return `s${now.toString(36)}${r}`;
}
export const isValidSessionId = (id: string) => /^s[0-9a-z]{18,30}$/.test(id);

/**
 * Turns what the student did into the exact documents to write atomically.
 * `progress` and `previousDay` must be FRESH (read inside the transaction for the touched pages).
 * Rejects anything not on today's task list, so a stale or duplicated client cannot double-count.
 */
export function buildSessionWrites(
  plan: MemorizationPlan, progress: Record<number, PageProgress>, today: string,
  input: SessionInput, client: SessionRecord['client'], sessionId: string,
  previousDay?: { newDone: number; reviewDone: number },
): SessionWrites {
  if (!isValidSessionId(sessionId)) throw new Error('Invalid session id');
  const tasks: DailyTasks = buildDailyTasks(plan, progress, today);
  const reviewable = new Set([...tasks.recentReview, ...tasks.farReview]);
  const allowedNew = new Set(tasks.newPages);
  const memorized = [...new Set(input.memorized)];
  for (const p of memorized) if (!allowedNew.has(p)) throw new Error(`Page ${p} is not a new page for today`);
  const ratingEntries = Object.entries(input.ratings).map(([k, v]) => [Number(k), v] as const);
  for (const [p, r] of ratingEntries) {
    if (!reviewable.has(p)) throw new Error(`Page ${p} is not due for review today`);
    if (!['good', 'hard', 'forgot'].includes(r)) throw new Error(`Invalid rating for page ${p}`);
  }
  if (!memorized.length && !ratingEntries.length) throw new Error('Nothing to save');

  const after: Record<number, PageProgress> = { ...progress };
  const pages: PageWrite[] = [];
  for (const p of memorized) { const x = memorizePage(plan, p, today); after[p] = x; pages.push({ ...x, lastSessionId: sessionId, updatedAt: SERVER }); }
  for (const [p, rating] of ratingEntries) { const x = reviewPage(plan, progress[p], rating, today); after[p] = x; pages.push({ ...x, lastSessionId: sessionId, updatedAt: SERVER }); }

  const ratingsOut: Record<string, Rating> = {};
  for (const [p, r] of ratingEntries) ratingsOut[String(p)] = r;
  return {
    sessionId,
    pages,
    session: { date: today, kind: 'daily', newPages: memorized, ratings: ratingsOut, client, assessment: SELF_ASSESSMENT, createdAt: SERVER },
    day: {
      date: today,
      newDone: (previousDay?.newDone ?? 0) + memorized.length,
      reviewDone: (previousDay?.reviewDone ?? 0) + ratingEntries.length,
      completed: isDayComplete(buildDailyTasks(plan, after, today)),
      lastSessionId: sessionId,
      updatedAt: SERVER,
    },
  };
}

/** Inventory documents (already-memorized pages), written in chunks of at most 450 per batch. */
export function chunk<T>(xs: T[], size = 450): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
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
      origin: d.origin === 'inventory' ? 'inventory' : 'new',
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
