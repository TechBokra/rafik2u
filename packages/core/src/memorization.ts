/**
 * Memorization & review engine shared by mobile and web. Pure functions, no I/O.
 *
 * Every pedagogical choice is a setting on the plan (unit, direction, pace, study days,
 * recent-review window, far-review method). Defaults are placeholders until the product
 * discovery session with Omar and teacher review.
 */
import { addDaysToIsoDate } from './review';

export type Direction = 'forward' | 'backward';
export type FarReviewMethod = 'spaced' | 'cycle';
export type Rating = 'good' | 'hard' | 'forgot';
export type SessionKind = 'new' | 'review';

export interface ReviewSettings {
  /** Pages memorized in the last N days are reviewed every study day ("الربط / المراجعة القريبة"). */
  recentDays: number;
  /** How older pages are revisited ("المراجعة البعيدة"). */
  farMethod: FarReviewMethod;
  /** spaced: days between successful reviews, by stage. */
  intervalsDays: number[];
  /** cycle: every memorized (non-recent) page is reviewed once every N days. */
  cycleDays: number;
  /** Upper bound on far-review pages per day. */
  maxReviewPerDay: number;
}

export interface MemorizationPlan {
  version: 1;
  unit: 'page';
  scope: { fromPage: number; toPage: number };
  direction: Direction;
  newPagesPerDay: number;
  /** 0 = Sunday … 6 = Saturday. */
  studyDays: number[];
  startDate: string; // YYYY-MM-DD
  technique: string; // free label, e.g. 'default-placeholder'
  review: ReviewSettings;
}

export type PageOrigin = 'new' | 'inventory';

export interface PageProgress {
  page: number;
  stage: number;
  memorizedAt: string;
  nextReview: string;
  lastReviewed: string;
  reviews: number;
  lapses: number;
  /** 'new' = memorized through Rafiq; 'inventory' = already memorized before starting (self-declared). */
  origin: PageOrigin;
}

export interface DailyTasks {
  date: string;
  /** false before the plan's startDate. */
  started: boolean;
  isStudyDay: boolean;
  newPages: number[];
  recentReview: number[];
  farReview: number[];
  remainingInGoal: number;
  /** Daily target and what is already done today (partial sessions). */
  newTarget: number;
  newDoneToday: number;
  reviewDoneToday: number;
  farCapRemaining: number;
}

export const DEFAULT_REVIEW: ReviewSettings = {
  recentDays: 5,
  farMethod: 'spaced',
  intervalsDays: [1, 3, 7, 14, 30],
  cycleDays: 14,
  maxReviewPerDay: 10,
};

export function defaultPlan(startDate: string, overrides: Partial<MemorizationPlan> = {}): MemorizationPlan {
  return {
    version: 1, unit: 'page', scope: { fromPage: 582, toPage: 604 }, direction: 'backward',
    newPagesPerDay: 1, studyDays: [0, 1, 2, 3, 4, 6], startDate, technique: 'default-placeholder',
    review: { ...DEFAULT_REVIEW }, ...overrides,
  };
}

/** Validation shared by the UI and mirrored in firestore.rules. Returns Arabic messages. */
export function validatePlan(p: MemorizationPlan): string[] {
  const e: string[] = [];
  const { fromPage, toPage } = p.scope;
  if (!Number.isInteger(fromPage) || !Number.isInteger(toPage) || fromPage < 1 || toPage > 604 || fromPage > toPage) e.push('نطاق الصفحات غير صحيح (١–٦٠٤).');
  if (!Number.isInteger(p.newPagesPerDay) || p.newPagesPerDay < 0 || p.newPagesPerDay > 5) e.push('عدد الصفحات الجديدة يوميًا بين ٠ و٥.');
  if (!p.studyDays.length || p.studyDays.some(d => !Number.isInteger(d) || d < 0 || d > 6) || new Set(p.studyDays).size !== p.studyDays.length) e.push('اختر يوم دراسة واحدًا على الأقل.');
  const r = p.review;
  if (!Number.isInteger(r.recentDays) || r.recentDays < 0 || r.recentDays > 30) e.push('أيام المراجعة القريبة بين ٠ و٣٠.');
  if (!['spaced', 'cycle'].includes(r.farMethod)) e.push('طريقة المراجعة البعيدة غير معروفة.');
  if (!r.intervalsDays.length || r.intervalsDays.length > 10 || r.intervalsDays.some((d, i) => !Number.isInteger(d) || d < 1 || d > 365 || (i > 0 && d < r.intervalsDays[i - 1]))) e.push('فواصل المراجعة يجب أن تكون أعدادًا متزايدة بين ١ و٣٦٥.');
  if (!Number.isInteger(r.cycleDays) || r.cycleDays < 1 || r.cycleDays > 60) e.push('دورة المراجعة بين ١ و٦٠ يومًا.');
  if (!Number.isInteger(r.maxReviewPerDay) || r.maxReviewPerDay < 1 || r.maxReviewPerDay > 40) e.push('الحد اليومي للمراجعة بين ١ و٤٠.');
  return e;
}

export function daysBetween(a: string, b: string): number {
  const t = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86_400_000);
}

export function weekday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Local calendar date of the device (not UTC), as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function goalPagesInOrder(plan: MemorizationPlan): number[] {
  const out: number[] = [];
  for (let p = plan.scope.fromPage; p <= plan.scope.toPage; p++) out.push(p);
  return plan.direction === 'backward' ? out.reverse() : out;
}

export function buildDailyTasks(plan: MemorizationPlan, progress: Record<number, PageProgress>, today: string): DailyTasks {
  const started = today >= plan.startDate;
  const isStudyDay = started && plan.studyDays.includes(weekday(today));
  const all = Object.values(progress);
  const age = (x: PageProgress) => daysBetween(x.memorizedAt, today);
  const memorizedToday = (x: PageProgress) => x.origin === 'new' && x.memorizedAt === today;
  const reviewedToday = (x: PageProgress) => x.lastReviewed === today && x.reviews > 0;
  const inRecentWindow = (x: PageProgress) => x.origin === 'new' && age(x) >= 1 && age(x) <= plan.review.recentDays;

  // Daily target counts pages memorized today, so finishing a session never unlocks extra new pages.
  const newDoneToday = all.filter(memorizedToday).length;
  const newQuota = Math.max(0, plan.newPagesPerDay - newDoneToday);
  const remaining = goalPagesInOrder(plan).filter(p => !progress[p]);

  const recent = all.filter(x => inRecentWindow(x) && !reviewedToday(x))
    .sort((a, b) => b.memorizedAt.localeCompare(a.memorizedAt) || a.page - b.page).map(x => x.page);
  // Far review: everything outside the recent window (inventory pages always), not memorized today.
  const farPool = all.filter(x => !memorizedToday(x) && !inRecentWindow(x) && (x.origin === 'inventory' || age(x) >= 1));
  const farDoneToday = farPool.filter(reviewedToday).length;
  const farCapRemaining = Math.max(0, plan.review.maxReviewPerDay - farDoneToday);
  const farOpen = farPool.filter(x => !reviewedToday(x));

  let far: number[];
  if (plan.review.farMethod === 'spaced') {
    far = farOpen.filter(x => x.nextReview <= today)
      .sort((a, b) => a.nextReview.localeCompare(b.nextReview) || a.page - b.page).map(x => x.page);
  } else {
    // Fixed cycle: far pages (mushaf order) split into cycleDays buckets counted from startDate.
    const n = plan.review.cycleDays;
    const day = ((daysBetween(plan.startDate, today) % n) + n) % n;
    const ordered = farPool.map(x => x.page).sort((a, b) => a - b);
    const bucket = new Set(ordered.filter((_, i) => i % n === day));
    const open = new Set(farOpen.map(x => x.page));
    const stale = farOpen.filter(x => daysBetween(x.lastReviewed, today) > n && !bucket.has(x.page)).map(x => x.page);
    far = [...stale, ...[...bucket].filter(p => open.has(p))];
  }
  const reviewDoneToday = all.filter(reviewedToday).length;
  return {
    date: today, started, isStudyDay,
    newPages: isStudyDay ? remaining.slice(0, newQuota) : [],
    recentReview: isStudyDay ? recent : [],
    farReview: isStudyDay ? far.slice(0, farCapRemaining) : [],
    remainingInGoal: remaining.length,
    newTarget: isStudyDay ? Math.min(plan.newPagesPerDay, newDoneToday + remaining.length) : 0,
    newDoneToday, reviewDoneToday, farCapRemaining,
  };
}

/** True when nothing is left for today (all of today's target done, or not a study day). */
export function isDayComplete(t: DailyTasks): boolean {
  return t.isStudyDay && t.newPages.length === 0 && t.recentReview.length === 0 && t.farReview.length === 0
    && (t.newDoneToday + t.reviewDoneToday > 0);
}

/** Record a newly memorized page. */
export function memorizePage(plan: MemorizationPlan, page: number, today: string): PageProgress {
  return { page, stage: 0, memorizedAt: today, lastReviewed: today, reviews: 0, lapses: 0, nextReview: addDaysToIsoDate(today, plan.review.intervalsDays[0]), origin: 'new' };
}

/**
 * Initial inventory: pages the student says they already know. They enter far review directly,
 * spread over the coming days so the daily cap is respected (no flood on day one).
 */
export function inventoryPages(plan: MemorizationPlan, pages: number[], progress: Record<number, PageProgress>, today: string): PageProgress[] {
  const fresh = [...new Set(pages)].filter(p => Number.isInteger(p) && p >= 1 && p <= 604 && !progress[p]).sort((a, b) => a - b);
  const perDay = Math.max(1, plan.review.maxReviewPerDay);
  return fresh.map((page, i) => ({
    page, stage: 0, memorizedAt: today, lastReviewed: today, reviews: 0, lapses: 0, origin: 'inventory',
    nextReview: addDaysToIsoDate(today, 1 + Math.floor(i / perDay)),
  }));
}

/** Apply a review rating. good → next stage; hard → same stage; forgot → back to first interval. */
export function reviewPage(plan: MemorizationPlan, prev: PageProgress, rating: Rating, today: string): PageProgress {
  const ints = plan.review.intervalsDays;
  const last = ints.length - 1;
  let stage = prev.stage;
  if (rating === 'good') stage = Math.min(prev.stage + 1, last);
  if (rating === 'forgot') stage = 0;
  const interval = rating === 'hard' ? Math.max(1, Math.ceil(ints[Math.min(stage, last)] / 2)) : ints[Math.min(stage, last)];
  return {
    ...prev, stage, lastReviewed: today, reviews: prev.reviews + 1,
    lapses: prev.lapses + (rating === 'forgot' ? 1 : 0), nextReview: addDaysToIsoDate(today, interval),
  };
}

export interface ProgressSummary {
  memorized: number;
  goalTotal: number;
  goalDone: number;
  percent: number;
  dueToday: number;
  streak: number;
  lapses: number;
}

/** completedDays: YYYY-MM-DD dates where the student completed all of that day's tasks. */
export function summarize(plan: MemorizationPlan, progress: Record<number, PageProgress>, completedDays: string[], today: string): ProgressSummary {
  const goal = goalPagesInOrder(plan);
  const done = goal.filter(p => progress[p]).length;
  const t = buildDailyTasks(plan, progress, today);
  const set = new Set(completedDays);
  let streak = 0;
  // Count back from today (or yesterday if today isn't finished yet), skipping non-study days.
  let d = set.has(today) ? today : addDaysToIsoDate(today, -1);
  for (let i = 0; i < 400; i++) {
    if (!plan.studyDays.includes(weekday(d))) { d = addDaysToIsoDate(d, -1); continue; }
    if (!set.has(d)) break;
    streak++; d = addDaysToIsoDate(d, -1);
  }
  return {
    memorized: Object.keys(progress).length, goalTotal: goal.length, goalDone: done,
    percent: goal.length ? Math.round((done / goal.length) * 100) : 0,
    dueToday: t.recentReview.length + t.farReview.length, streak,
    lapses: Object.values(progress).reduce((s, x) => s + x.lapses, 0),
  };
}

export const RATING_LABELS_AR: Record<Rating, string> = { good: 'متقن', hard: 'فيه تردد', forgot: 'نسيت' };
export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
