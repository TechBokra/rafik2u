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

export interface PageProgress {
  page: number;
  stage: number;
  memorizedAt: string;
  nextReview: string;
  lastReviewed: string;
  reviews: number;
  lapses: number;
}

export interface DailyTasks {
  date: string;
  isStudyDay: boolean;
  newPages: number[];
  recentReview: number[];
  farReview: number[];
  remainingInGoal: number;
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
  const isStudyDay = plan.studyDays.includes(weekday(today));
  const remaining = goalPagesInOrder(plan).filter(p => !progress[p]);
  const all = Object.values(progress);
  const doneToday = (x: PageProgress) => x.lastReviewed === today;
  const recent = all.filter(x => !doneToday(x) && daysBetween(x.memorizedAt, today) >= 1 && daysBetween(x.memorizedAt, today) <= plan.review.recentDays)
    .sort((a, b) => b.memorizedAt.localeCompare(a.memorizedAt) || a.page - b.page).map(x => x.page);
  const recentSet = new Set(recent);
  const older = all.filter(x => !recentSet.has(x.page) && !doneToday(x) && daysBetween(x.memorizedAt, today) > plan.review.recentDays);

  let far: number[];
  if (plan.review.farMethod === 'spaced') {
    far = older.filter(x => x.nextReview <= today)
      .sort((a, b) => a.nextReview.localeCompare(b.nextReview) || a.page - b.page).map(x => x.page);
  } else {
    // Fixed cycle: memorized pages (in mushaf order) split into cycleDays buckets; today's bucket is due.
    const ordered = older.map(x => x.page).sort((a, b) => a - b);
    const n = plan.review.cycleDays;
    const day = ((daysBetween(plan.startDate, today) % n) + n) % n;
    far = ordered.filter((_, i) => i % n === day);
    // Pages whose last review is older than a full cycle are pulled in first.
    const stale = older.filter(x => daysBetween(x.lastReviewed, today) > n && !far.includes(x.page)).map(x => x.page);
    far = [...stale, ...far];
  }
  return {
    date: today,
    isStudyDay,
    newPages: isStudyDay ? remaining.slice(0, plan.newPagesPerDay) : [],
    recentReview: isStudyDay ? recent : [],
    farReview: isStudyDay ? far.slice(0, plan.review.maxReviewPerDay) : [],
    remainingInGoal: remaining.length,
  };
}

/** Record a newly memorized page. */
export function memorizePage(plan: MemorizationPlan, page: number, today: string): PageProgress {
  return { page, stage: 0, memorizedAt: today, lastReviewed: today, reviews: 0, lapses: 0, nextReview: addDaysToIsoDate(today, plan.review.intervalsDays[0]) };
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
