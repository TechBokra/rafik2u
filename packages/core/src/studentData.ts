/**
 * Firestore data contract for the student journey (mirrored by firestore.rules and its tests).
 *
 *   users/{uid}                     profile        { displayName, createdAt }
 *   users/{uid}/plan/active         plan           MemorizationPlan + updatedAt
 *   users/{uid}/pages/{page}        page progress  PageProgress + lastSessionId + updatedAt   (page = "1".."604")
 *   users/{uid}/surahs/{n}          ayah-mode progress per surah (SurahProgress + lastSessionId + updatedAt)
 *   users/{uid}/sessions/{id}       session log    create-only, immutable
 *   users/{uid}/days/{YYYY-MM-DD}   daily summary  { date, newDone, reviewDone, newAyahsDone, completed, lastSessionId, updatedAt }
 *
 * Owner reads/writes own data; admin claim gets read-only visibility for support.
 * No other access. Timestamps marked SERVER are set with serverTimestamp() by each SDK.
 * Recordings and guest data never reach Firestore unless the guest signs in (then only progress is imported).
 */
import {
  buildDailyTasks, buildExtraMemorizationTasks, isDayComplete, memorizePage, pageCompleteByAyahs, reviewPage, reviewSurah, segmentSize,
  type AyahSegment, type DailyTasks, type MemorizationPlan, type PageProgress, type Rating, type SurahProgress,
} from './memorization';
import { ayahIdOf, pageOfId, SURAH_AYAH_COUNTS } from './quranIndex';

export const SERVER = Symbol('serverTimestamp');
export type Server = typeof SERVER;

export const paths = {
  profile: (uid: string) => `users/${uid}`,
  plan: (uid: string) => `users/${uid}/plan/active`,
  memorizedInventory: (uid: string) => `users/${uid}/inventory/active`,
  exactWard: (uid: string) => `users/${uid}/inventory/exact`,
  pages: (uid: string) => `users/${uid}/pages`,
  page: (uid: string, page: number) => `users/${uid}/pages/${page}`,
  sessions: (uid: string) => `users/${uid}/sessions`,
  days: (uid: string) => `users/${uid}/days`,
  day: (uid: string, date: string) => `users/${uid}/days/${date}`,
  surahs: (uid: string) => `users/${uid}/surahs`,
  surah: (uid: string, n: number) => `users/${uid}/surahs/${n}`,
};

/** Every progress record written by a student is self-reported. */
export const SELF_ASSESSMENT = 'self' as const;

/** Marker for documents created by the one-time guest → account import (create-only; never overwrites). */
export const IMPORT_MARKER = 'import' as const;

export interface SessionRecord {
  date: string;
  kind: 'daily';
  newPages: number[];
  /** Ayah mode: segments memorized in this session (empty in page mode). */
  newAyahs: AyahSegment[];
  ratings: Record<string, Rating>;
  /** Ayah-level revision (0.3.1): self-ratings for surah review units, keyed by surah number. */
  surahRatings: Record<string, Rating>;
  client: 'web' | 'android' | 'ios';
  assessment: typeof SELF_ASSESSMENT;
  createdAt: Server;
}
export interface DaySummary { date: string; newDone: number; reviewDone: number; newAyahsDone: number; completed: boolean; lastSessionId: string; updatedAt: Server }
export type PageWrite = PageProgress & { lastSessionId: string | null; updatedAt: Server };
export type SurahWrite = SurahProgress & { lastSessionId: string | null; updatedAt: Server };

export interface SessionInput {
  /** Explicit opt-in; validated against fresh progress after the assigned ward is completed. */
  extra?: boolean;
  /** Pages from today's newPages the student confirms as memorized (page mode). */
  memorized: number[];
  /** Self-ratings for review pages (recent + far). */
  ratings: Record<number, Rating>;
  /** Ayah mode: segments completed now. Each must start where today's offered segment starts; stopping early is allowed. */
  ayahs?: AyahSegment[];
  /** Self-ratings for today's surah review units (ayah-level revision). */
  surahRatings?: Record<number, Rating>;
}

export interface SessionWrites {
  sessionId: string;
  pages: PageWrite[];
  surahs: SurahWrite[];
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
 * `progress`, `surahs` and `previousDay` must be FRESH (read inside the transaction).
 * Rejects anything not on today's task list, so a stale or duplicated client cannot double-count.
 */
export function buildSessionWrites(
  plan: MemorizationPlan, progress: Record<number, PageProgress>, today: string,
  input: SessionInput, client: SessionRecord['client'], sessionId: string,
  previousDay?: { newDone: number; reviewDone: number; newAyahsDone?: number },
  surahs: Record<number, SurahProgress> = {},
): SessionWrites {
  if (!isValidSessionId(sessionId)) throw new Error('Invalid session id');
  const tasks: DailyTasks = buildDailyTasks(plan, progress, today, surahs);
  const reviewable = new Set([...tasks.recentReview, ...tasks.farReview]);
  if (input.extra && (Object.keys(input.ratings).length || Object.keys(input.surahRatings ?? {}).length)) throw new Error('Extra memorization must be saved separately from review');
  const offeredNew = input.extra ? buildExtraMemorizationTasks(plan, progress, today, surahs) : tasks;
  const allowedNew = new Set(offeredNew.newPages);
  const memorizedIn = [...new Set(input.memorized)];
  for (const p of memorizedIn) if (!allowedNew.has(p)) throw new Error(`Page ${p} is not a new page for today`);
  const ratingEntries = Object.entries(input.ratings).map(([k, v]) => [Number(k), v] as const);
  for (const [p, r] of ratingEntries) {
    if (!reviewable.has(p)) throw new Error(`Page ${p} is not due for review today`);
    if (!['good', 'hard', 'forgot'].includes(r)) throw new Error(`Invalid rating for page ${p}`);
  }

  const segs: AyahSegment[] = [];
  for (const x of input.ayahs ?? []) {
    const offered = offeredNew.newAyahs.find(o => o.surah === x.surah);
    if (!offered || x.from !== offered.from || x.to < x.from || x.to > offered.to) throw new Error(`Ayahs ${x.surah}:${x.from}-${x.to} are not today's new ayahs`);
    if (segs.some(o => o.surah === x.surah)) throw new Error('Duplicate surah segment');
    segs.push({ surah: x.surah, from: x.from, to: x.to });
  }
  const reviewableSurahs = new Set(tasks.surahReview.map(x => x.surah));
  const surahRatingEntries = Object.entries(input.surahRatings ?? {}).map(([k, v]) => [Number(k), v] as const);
  for (const [n, r] of surahRatingEntries) {
    if (!reviewableSurahs.has(n)) throw new Error(`Surah ${n} is not due for review today`);
    if (!['good', 'hard', 'forgot'].includes(r)) throw new Error(`Invalid rating for surah ${n}`);
    if (segs.some(x => x.surah === n)) throw new Error('A surah cannot be memorized and reviewed in the same save');
  }
  if (!memorizedIn.length && !ratingEntries.length && !segs.length && !surahRatingEntries.length) throw new Error('Nothing to save');

  const after: Record<number, PageProgress> = { ...progress };
  const afterSurahs: Record<number, SurahProgress> = { ...surahs };
  const surahWrites: SurahWrite[] = [];
  for (const x of segs) {
    const prev = surahs[x.surah];
    const next: SurahProgress = {
      ...(prev?.review ? { review: prev.review } : {}),
      surah: x.surah, done: x.to, startedOn: prev?.startedOn ?? today, updatedOn: today,
      // todayStart is where today's work began; a record behind tracked pages starts at the offered position.
      todayStart: prev && prev.updatedOn === today ? prev.todayStart : x.from - 1,
      completedOn: x.to === SURAH_AYAH_COUNTS[x.surah - 1] ? today : null,
    };
    afterSurahs[x.surah] = next;
    surahWrites.push({ ...next, lastSessionId: sessionId, updatedAt: SERVER });
  }
  for (const [n, rating] of surahRatingEntries) {
    const next = reviewSurah(plan, surahs[n], rating, today);
    afterSurahs[n] = next;
    surahWrites.push({ ...next, lastSessionId: sessionId, updatedAt: SERVER });
  }
  // Pages that became fully memorized through ayahs enter page review as newly memorized pages.
  const completedPages = new Set<number>();
  for (const x of segs) {
    for (let a = x.from; a <= x.to; a++) {
      const p = pageOfId(ayahIdOf(x.surah, a));
      if (!progress[p] && pageCompleteByAyahs(p, afterSurahs, progress)) completedPages.add(p);
    }
  }
  const memorized = [...memorizedIn, ...[...completedPages].sort((a, b) => a - b)];
  if (memorized.length > 5) throw new Error('Too many pages in one session');

  const pages: PageWrite[] = [];
  for (const p of memorized) { const x = memorizePage(plan, p, today); after[p] = x; pages.push({ ...x, lastSessionId: sessionId, updatedAt: SERVER }); }
  for (const [p, rating] of ratingEntries) { const x = reviewPage(plan, progress[p], rating, today); after[p] = x; pages.push({ ...x, lastSessionId: sessionId, updatedAt: SERVER }); }

  const ratingsOut: Record<string, Rating> = {};
  for (const [p, r] of ratingEntries) ratingsOut[String(p)] = r;
  const surahRatingsOut: Record<string, Rating> = {};
  for (const [n, r] of surahRatingEntries) surahRatingsOut[String(n)] = r;
  return {
    sessionId,
    pages,
    surahs: surahWrites,
    session: { date: today, kind: 'daily', newPages: memorized, newAyahs: segs, ratings: ratingsOut, surahRatings: surahRatingsOut, client, assessment: SELF_ASSESSMENT, createdAt: SERVER },
    day: {
      date: today,
      newDone: (previousDay?.newDone ?? 0) + memorized.length,
      reviewDone: (previousDay?.reviewDone ?? 0) + ratingEntries.length + surahRatingEntries.length,
      newAyahsDone: (previousDay?.newAyahsDone ?? 0) + segs.reduce((n, x) => n + segmentSize(x), 0),
      completed: isDayComplete(buildDailyTasks(plan, after, today, afterSurahs)),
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

export function surahsFromDocs(docs: Array<Record<string, unknown>>): Record<number, SurahProgress> {
  const out: Record<number, SurahProgress> = {};
  for (const d of docs) {
    const surah = Number(d.surah);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) continue;
    const done = Math.min(SURAH_AYAH_COUNTS[surah - 1], Math.max(0, Number(d.done) || 0));
    out[surah] = {
      surah, done, startedOn: String(d.startedOn), updatedOn: String(d.updatedOn),
      todayStart: Math.min(done, Math.max(0, Number(d.todayStart) || 0)),
      completedOn: typeof d.completedOn === 'string' ? d.completedOn : null,
      ...(reviewFromDoc(d.review) ? { review: reviewFromDoc(d.review)! } : {}),
    };
  }
  return out;
}

function reviewFromDoc(r: unknown): SurahProgress['review'] | null {
  if (!r || typeof r !== 'object') return null;
  const x = r as Record<string, unknown>;
  if (typeof x.rNext !== 'string') return null;
  return { rStage: Number(x.rStage) || 0, rNext: x.rNext, rLast: typeof x.rLast === 'string' ? x.rLast : null, rCount: Number(x.rCount) || 0, rLapses: Number(x.rLapses) || 0 };
}

/** Strip a plan read from Firestore down to the known shape (older plans default to 5 ayahs/day). */
export function planFromDoc(d: Record<string, unknown> | undefined): MemorizationPlan | null {
  if (!d || d.version !== 1) return null;
  const r = d.review as MemorizationPlan['review'];
  const s = d.scope as MemorizationPlan['scope'];
  return {
    version: 1, unit: d.unit === 'ayah' ? 'ayah' : 'page', scope: { fromPage: s.fromPage, toPage: s.toPage },
    direction: d.direction as MemorizationPlan['direction'],
    newPagesPerDay: Number(d.newPagesPerDay),
    newAyahsPerDay: Number.isInteger(d.newAyahsPerDay) ? Number(d.newAyahsPerDay) : 5,
    studyDays: (d.studyDays as number[]).map(Number), startDate: String(d.startDate), technique: String(d.technique),
    review: { recentDays: r.recentDays, farMethod: r.farMethod, intervalsDays: [...r.intervalsDays], cycleDays: r.cycleDays, maxReviewPerDay: r.maxReviewPerDay },
    ...(d.catchUp === 'spread' || d.catchUp === 'rest' || d.catchUp === 'extend' ? { catchUp: d.catchUp } : {}),
    ...(d.mode === 'memorize' || d.mode === 'revise' ? { mode: d.mode } : {}),
    ...(Array.isArray(d.juzs) && d.juzs.length ? { juzs: (d.juzs as unknown[]).map(Number) } : {}),
    ...(Array.isArray(d.surahs) && d.surahs.length ? { surahs: (d.surahs as unknown[]).map(Number) } : {}),
    ...(Number.isInteger(d.revisePagesPerDay) ? { revisePagesPerDay: Number(d.revisePagesPerDay) } : {}),
  };
}

/**
 * Guest → account import (one time, create-only). Only pages and surahs missing in the cloud are created,
 * the local plan is used only if the account has none, and nothing in the cloud is overwritten.
 * Local history (sessions, days, recordings) stays on the device.
 */
export interface ImportPlan { plan: MemorizationPlan | null; pages: PageWrite[]; surahs: SurahWrite[] }
export interface ProgressState { plan: MemorizationPlan | null; progress: Record<number, PageProgress>; surahs: Record<number, SurahProgress> }
export function buildImport(local: ProgressState, cloud: ProgressState, today: string): ImportPlan {
  const pages: PageWrite[] = Object.values(local.progress)
    .filter(x => !cloud.progress[x.page] && x.memorizedAt <= today && x.lastReviewed <= today && x.lastReviewed >= x.memorizedAt && x.nextReview > x.lastReviewed)
    .sort((a, b) => a.page - b.page)
    .map(x => ({ ...x, lastSessionId: IMPORT_MARKER, updatedAt: SERVER }));
  const surahs: SurahWrite[] = Object.values(local.surahs)
    .filter(x => !cloud.surahs[x.surah] && x.done > 0 && x.updatedOn <= today)
    .sort((a, b) => a.surah - b.surah)
    .map(x => ({ ...x, lastSessionId: IMPORT_MARKER, updatedAt: SERVER }));
  return { plan: cloud.plan ? null : local.plan, pages, surahs };
}

/**
 * RAFIQ-14 review: classify every guest record against the account before anything is offered or finalized.
 * A cloud document existing for the same surah or page does not mean the progress is the same.
 *
 *   transferable — the account has no record; the create-only import adds it (exactly `buildImport`'s set).
 *   identical    — the account has the same memorized content (surah: same `done`; page: same schedule).
 *   covered      — the account already holds at least the device's memorized content (surah: account `done`
 *                  is higher; page: memorized in both, the account's review schedule is kept).
 *   conflict     — the device holds memorized content the account lacks and the create-only import cannot add it
 *                  (surah: device `done` is higher than the account's), or the record is not valid to transfer.
 *                  Conflicts are never transferred, never overwritten in the cloud, and keep the guest data on
 *                  the device until the learner decides.
 */
export interface SurahConflict { surah: number; deviceDone: number; accountDone: number }
export interface ImportClassification {
  plan: ImportPlan;
  planStatus: 'add' | 'identical' | 'account-kept' | 'none';
  pages: { transferable: number[]; identical: number[]; covered: number[]; conflict: number[] };
  surahs: { transferable: number[]; identical: number[]; covered: number[]; conflict: SurahConflict[] };
}

export function classifyImport(local: ProgressState, cloud: ProgressState, today: string): ImportClassification {
  const plan = buildImport(local, cloud, today);
  const transferablePages = new Set(plan.pages.map(p => p.page));
  const transferableSurahs = new Set(plan.surahs.map(s => s.surah));
  const pages: ImportClassification['pages'] = { transferable: [], identical: [], covered: [], conflict: [] };
  for (const x of Object.values(local.progress).sort((a, b) => a.page - b.page)) {
    const c = cloud.progress[x.page];
    if (transferablePages.has(x.page)) pages.transferable.push(x.page);
    else if (!c) pages.conflict.push(x.page);   // not valid to transfer (e.g. dates after today): kept on the device
    else if (c.stage === x.stage && c.memorizedAt === x.memorizedAt && c.nextReview === x.nextReview && c.lastReviewed === x.lastReviewed) pages.identical.push(x.page);
    else pages.covered.push(x.page);
  }
  const surahs: ImportClassification['surahs'] = { transferable: [], identical: [], covered: [], conflict: [] };
  for (const x of Object.values(local.surahs).sort((a, b) => a.surah - b.surah)) {
    if (x.done <= 0) continue;                    // nothing memorized: nothing to move or lose
    const c = cloud.surahs[x.surah];
    if (transferableSurahs.has(x.surah)) surahs.transferable.push(x.surah);
    else if (!c) surahs.conflict.push({ surah: x.surah, deviceDone: x.done, accountDone: 0 });
    else if (c.done === x.done) surahs.identical.push(x.surah);
    else if (c.done > x.done) surahs.covered.push(x.surah);
    else surahs.conflict.push({ surah: x.surah, deviceDone: x.done, accountDone: c.done });
  }
  const planStatus = !local.plan ? 'none' : plan.plan ? 'add'
    : JSON.stringify(local.plan) === JSON.stringify(cloud.plan) ? 'identical' : 'account-kept';
  return { plan, planStatus, pages, surahs };
}

/** True when the import cannot carry everything memorized on the device into the account. */
export const hasImportConflicts = (c: ImportClassification) => c.pages.conflict.length > 0 || c.surahs.conflict.length > 0;
/** True when the create-only import would write something. */
export const hasTransferable = (c: ImportClassification) => !!c.plan.plan || c.plan.pages.length > 0 || c.plan.surahs.length > 0;
