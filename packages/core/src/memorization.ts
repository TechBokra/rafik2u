/**
 * Memorization & review engine shared by mobile and web. Pure functions, no I/O.
 *
 * Every pedagogical choice is a setting on the plan (unit, direction, pace, study days,
 * recent-review window, far-review method). Defaults are placeholders until the product
 * discovery session with Omar and teacher review.
 */
import { addDaysToIsoDate } from './review';
import { ayahIdOf, pageIdRange, pageOfId, refOfId, SURAH_AYAH_COUNTS, surahsWithinPages } from './quranIndex';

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

/** page: daily target in pages. ayah: daily target in ayahs, surah by surah (pages enter review once complete). */
export type PlanUnit = 'page' | 'ayah';

export interface MemorizationPlan {
  version: 1;
  unit: PlanUnit;
  scope: { fromPage: number; toPage: number };
  direction: Direction;
  newPagesPerDay: number;
  /** Used when unit === 'ayah' (1..20). Kept on every plan so switching units keeps the choice. */
  newAyahsPerDay: number;
  /** 0 = Sunday … 6 = Saturday. */
  studyDays: number[];
  startDate: string; // YYYY-MM-DD
  technique: string; // free label, e.g. 'default-placeholder'
  review: ReviewSettings;
  /** What happens after a missed study day (Omar 0.7, from Mahyay M06): push the finish date, spread the backlog
   *  over the next study days (at most half a dose extra per day), or make it up on rest days. Absent = 'extend'. */
  catchUp?: CatchUp;
  /** Owner, 2 Jan 2027: 'memorize' (start or continue, with review) or 'revise' (تعهّد for those who finished:
   *  review only, a daily amount of pages over the scope). Absent = 'memorize'. */
  mode?: PlanMode;
  /** Explicit scope (Mahyay HifzScope): chosen juz numbers or surah numbers. Surahs win if both are set.
   *  `scope` stays the covering page range for older readers. */
  juzs?: number[];
  surahs?: number[];
  /** revise: pages reviewed per study day (1–40). */
  revisePagesPerDay?: number;
}
export type CatchUp = 'extend' | 'spread' | 'rest';
export type PlanMode = 'memorize' | 'revise';

export type PageOrigin = 'new' | 'inventory';

/** Ayah-mode progress for one surah: ayahs 1..done are memorized (memorization goes in order within a surah). */
export interface SurahProgress {
  surah: number;
  done: number;
  startedOn: string;
  updatedOn: string;
  /** `done` at the start of `updatedOn` (so today's work is done - todayStart when updatedOn is today). */
  todayStart: number;
  completedOn: string | null;
  /** Ayah-level revision schedule (optional: absent on documents written before 0.3.1). */
  review?: SurahReview;
}
export interface SurahReview { rStage: number; rNext: string; rLast: string | null; rCount: number; rLapses: number }
export interface AyahSegment { surah: number; from: number; to: number }
/** A surah review unit: memorized ayahs of a surah that are NOT on a page already in page review. */
/**
 * One surah review unit. `segments` are the exact ayah ranges to review (disjoint when tracked pages sit
 * between them — those ayahs are reviewed as pages). `from`/`to` are the first and last ayah, for labels only.
 */
export interface SurahReviewTask extends AyahSegment { near: boolean; segments: AyahSegment[] }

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
  unit: PlanUnit;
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
  /** Ayah mode: today's new ayahs (at most 3 segments; continues into the next surah when one is finished). */
  newAyahs: AyahSegment[];
  newAyahTarget: number;
  newAyahsDoneToday: number;
  /** Ayah mode: the surah being memorized now (null when the goal is complete), and the one after it. */
  currentSurah: number | null;
  nextSurah: number | null;
  /** Ayah mode: what is already memorized of the current, unfinished surah (a short warm-up "ربط"). */
  warmup: AyahSegment | null;
  /** Surahs finished today (for a celebration and "next surah" prompt). */
  surahsCompletedToday: number[];
  /**
   * Ayah-level revision (0.3.1): memorized ayahs not yet covered by page review — partial pages and
   * completed short surahs on a shared page. `near` = recently memorized (ربط), otherwise spaced review.
   * Never overlaps page review: ayahs on tracked pages are excluded.
   */
  surahReview: SurahReviewTask[];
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
    newPagesPerDay: 1, newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 6], startDate, technique: 'default-placeholder',
    review: { ...DEFAULT_REVIEW }, ...overrides,
  };
}

/** Validation shared by the UI and mirrored in firestore.rules. Returns Arabic messages. */
export function validatePlan(p: MemorizationPlan): string[] {
  const e: string[] = [];
  const { fromPage, toPage } = p.scope;
  if (!Number.isInteger(fromPage) || !Number.isInteger(toPage) || fromPage < 1 || toPage > 604 || fromPage > toPage) e.push('نطاق الصفحات غير صحيح (١–٦٠٤).');
  if (!Number.isInteger(p.newPagesPerDay) || p.newPagesPerDay < 0 || p.newPagesPerDay > 5) e.push('عدد الصفحات الجديدة يوميًا بين ٠ و٥.');
  if (!['page', 'ayah'].includes(p.unit)) e.push('وحدة الحفظ غير معروفة.');
  if (!Number.isInteger(p.newAyahsPerDay) || p.newAyahsPerDay < 1 || p.newAyahsPerDay > 20) e.push('عدد الآيات الجديدة يوميًا بين ١ و٢٠.');
  if (p.unit === 'ayah' && surahsWithinPages(fromPage, toPage).length === 0) e.push('النطاق لا يحتوي على سورة كاملة؛ اختر سورًا كاملة للحفظ بالآيات.');
  if (!p.studyDays.length || p.studyDays.some(d => !Number.isInteger(d) || d < 0 || d > 6) || new Set(p.studyDays).size !== p.studyDays.length) e.push('اختر يوم دراسة واحدًا على الأقل.');
  const r = p.review;
  if (!Number.isInteger(r.recentDays) || r.recentDays < 0 || r.recentDays > 30) e.push('أيام المراجعة القريبة بين ٠ و٣٠.');
  if (!['spaced', 'cycle'].includes(r.farMethod)) e.push('طريقة المراجعة البعيدة غير معروفة.');
  if (!r.intervalsDays.length || r.intervalsDays.length > 10 || r.intervalsDays.some((d, i) => !Number.isInteger(d) || d < 1 || d > 365 || (i > 0 && d < r.intervalsDays[i - 1]))) e.push('فواصل المراجعة يجب أن تكون أعدادًا متزايدة بين ١ و٣٦٥.');
  if (!Number.isInteger(r.cycleDays) || r.cycleDays < 1 || r.cycleDays > 60) e.push('دورة المراجعة بين ١ و٦٠ يومًا.');
  if (!Number.isInteger(r.maxReviewPerDay) || r.maxReviewPerDay < 1 || r.maxReviewPerDay > 40) e.push('الحد اليومي للمراجعة بين ١ و٤٠.');
  if (p.catchUp !== undefined && !['extend', 'spread', 'rest'].includes(p.catchUp)) e.push('اختيار الأيام الفائتة غير معروف.');
  if (p.mode !== undefined && !['memorize', 'revise'].includes(p.mode)) e.push('نوع الخطة غير معروف.');
  const list = (xs: number[] | undefined, max: number) => xs === undefined || (Array.isArray(xs) && xs.length >= 1 && xs.length <= max && xs.every(x => Number.isInteger(x) && x >= 1 && x <= max) && new Set(xs).size === xs.length);
  if (!list(p.juzs, 30)) e.push('اختر الأجزاء من ١ إلى ٣٠.');
  if (!list(p.surahs, 114)) e.push('اختر السور من ١ إلى ١١٤.');
  if (p.mode === 'revise' && (!Number.isInteger(p.revisePagesPerDay) || p.revisePagesPerDay! < 1 || p.revisePagesPerDay! > 40)) e.push('صفحات التعهّد يوميًا بين ١ و٤٠.');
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
  if (plan.surahs?.length) {
    const set = new Set<number>();
    for (const su of plan.surahs) { const a = pageOfId(ayahIdOf(su, 1)), b = pageOfId(ayahIdOf(su, SURAH_AYAH_COUNTS[su - 1])); for (let p = a; p <= b; p++) set.add(p); }
    out.push(...[...set].sort((x, y) => x - y));
  } else if (plan.juzs?.length) {
    const set = new Set<number>();
    for (const j of plan.juzs) { const r = juzPageRange(j); for (let p = r.fromPage; p <= r.toPage; p++) set.add(p); }
    out.push(...[...set].sort((x, y) => x - y));
  } else for (let p = plan.scope.fromPage; p <= plan.scope.toPage; p++) out.push(p);
  return plan.direction === 'backward' ? out.reverse() : out;
}
/** Juz starts (surah, ayah), the standard division used by the Madani Mushaf. */
export const JUZ_STARTS: readonly (readonly [number, number])[] = [[1,1],[2,142],[2,253],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],[9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],[29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
/** Exact ayah ids of a juz. */
export function juzAyahIdRange(j: number): { fromId: number; toId: number } {
  const from = ayahIdOf(JUZ_STARTS[j - 1][0], JUZ_STARTS[j - 1][1]);
  return { fromId: from, toId: j === 30 ? 6236 : ayahIdOf(JUZ_STARTS[j][0], JUZ_STARTS[j][1]) - 1 };
}
/** Pages a juz touches (a boundary page can be shared with the next juz). */
export function juzPageRange(j: number): { fromPage: number; toPage: number } {
  const r = juzAyahIdRange(j); return { fromPage: pageOfId(r.fromId), toPage: pageOfId(r.toId) };
}
/** The covering page range of an explicit scope (kept in `scope` for older readers and rules). */
export function coveringScope(plan: Pick<MemorizationPlan, 'surahs' | 'juzs' | 'scope' | 'direction'>): { fromPage: number; toPage: number } {
  const pages = goalPagesInOrder({ ...(plan as MemorizationPlan) });
  return pages.length ? { fromPage: Math.min(...pages), toPage: Math.max(...pages) } : plan.scope;
}

/** Ayah mode: whole surahs inside the plan's page scope, in memorization order. */
export function goalSurahsInOrder(plan: MemorizationPlan): number[] {
  if (plan.surahs?.length) { const s = [...plan.surahs].sort((a, b) => a - b); return plan.direction === 'backward' ? s.reverse() : s; }
  if (plan.juzs?.length) {
    const pages = new Set(goalPagesInOrder(plan)), s: number[] = [];
    for (let su = 1; su <= 114; su++) { const a = pageOfId(ayahIdOf(su, 1)), b = pageOfId(ayahIdOf(su, SURAH_AYAH_COUNTS[su - 1])); if (pages.has(a) && pages.has(b)) s.push(su); }
    return plan.direction === 'backward' ? s.reverse() : s;
  }
  const s = surahsWithinPages(plan.scope.fromPage, plan.scope.toPage);
  return plan.direction === 'backward' ? s.reverse() : s;
}

/**
 * Ayahs of a surah already memorized as a contiguous prefix: the surah record, extended by
 * pages that are already in progress (e.g. declared in the inventory or memorized page by page).
 */
export function effectiveSurahDone(surah: number, surahs: Record<number, SurahProgress>, progress: Record<number, PageProgress>): number {
  const n = SURAH_AYAH_COUNTS[surah - 1];
  let done = Math.min(n, surahs[surah]?.done ?? 0);
  while (done < n && progress[pageOfId(ayahIdOf(surah, done + 1))]) done++;
  return done;
}

/** True when every ayah on the page is memorized according to the surah records (or the page is already tracked). */
export function pageCompleteByAyahs(page: number, surahs: Record<number, SurahProgress>, progress: Record<number, PageProgress>): boolean {
  if (progress[page]) return true;
  const [a, b] = pageIdRange(page);
  for (let id = a; id <= b; id++) {
    const r = refOfId(id);
    if ((surahs[r.surah]?.done ?? 0) < r.ayah) return false;
  }
  return true;
}

export const segmentSize = (x: AyahSegment) => x.to - x.from + 1;

/** Review schedule of a surah record, with defaults for documents written before 0.3.1. */
export function surahReviewOf(plan: MemorizationPlan, s: SurahProgress): SurahReview {
  return s.review ?? { rStage: 0, rNext: addDaysToIsoDate(s.updatedOn, plan.review.intervalsDays[0] ?? 1), rLast: null, rCount: 0, rLapses: 0 };
}

/** Memorized ayahs of a surah that are not on a tracked page (contiguous within 1..done), or null. */
/** Ayahs 1..upTo of a surah that are NOT on a tracked page, as maximal disjoint ranges (0.3.2). */
export function uncoveredRanges(s: SurahProgress, progress: Record<number, PageProgress>, upTo = s.done): AyahSegment[] {
  const out: AyahSegment[] = [];
  for (let a = 1; a <= Math.min(upTo, s.done); a++) {
    if (progress[pageOfId(ayahIdOf(s.surah, a))]) continue;
    const last = out[out.length - 1];
    if (last && last.to === a - 1) last.to = a; else out.push({ surah: s.surah, from: a, to: a });
  }
  return out;
}
/** @deprecated since 0.3.2 — spans tracked pages between ranges. Kept for callers that only need the bounds. */
export function uncoveredRange(s: SurahProgress, progress: Record<number, PageProgress>): AyahSegment | null {
  const r = uncoveredRanges(s, progress);
  return r.length ? { surah: s.surah, from: r[0].from, to: r[r.length - 1].to } : null;
}

export function reviewSurah(plan: MemorizationPlan, s: SurahProgress, rating: Rating, today: string): SurahProgress {
  const prev = surahReviewOf(plan, s);
  const ints = plan.review.intervalsDays, last = ints.length - 1;
  let stage = prev.rStage;
  if (rating === 'good') stage = Math.min(prev.rStage + 1, last);
  if (rating === 'forgot') stage = 0;
  const interval = rating === 'hard' ? Math.max(1, Math.ceil(ints[Math.min(stage, last)] / 2)) : ints[Math.min(stage, last)];
  return { ...s, review: { rStage: stage, rLast: today, rCount: prev.rCount + 1, rLapses: prev.rLapses + (rating === 'forgot' ? 1 : 0), rNext: addDaysToIsoDate(today, interval) } };
}

export function buildDailyTasks(plan: MemorizationPlan, progress: Record<number, PageProgress>, today: string, surahs: Record<number, SurahProgress> = {}): DailyTasks {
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
  // Far reviews of surah units done today share the same daily cap.
  const surahFarDoneToday = Object.values(surahs).filter(x => x.done > 0 && x.review?.rLast === today && daysBetween(x.updatedOn, today) > plan.review.recentDays).length;
  const farCapRemaining = Math.max(0, plan.review.maxReviewPerDay - farDoneToday - surahFarDoneToday);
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

  // ── Ayah mode ──
  const ayahMode = plan.unit === 'ayah';
  const order = ayahMode ? goalSurahsInOrder(plan) : [];
  const newAyahsDoneToday = Object.values(surahs).filter(x => x.updatedOn === today).reduce((n, x) => n + Math.max(0, x.done - x.todayStart), 0);
  const open = order.filter(su => effectiveSurahDone(su, surahs, progress) < SURAH_AYAH_COUNTS[su - 1]);
  const remainingAyahs = open.reduce((n, su) => n + SURAH_AYAH_COUNTS[su - 1] - effectiveSurahDone(su, surahs, progress), 0);
  const newAyahs: AyahSegment[] = [];
  if (ayahMode && isStudyDay) {
    let quota = Math.max(0, plan.newAyahsPerDay - newAyahsDoneToday);
    for (const su of open) {
      if (quota <= 0 || newAyahs.length === 3) break;
      const done = effectiveSurahDone(su, surahs, progress);
      const take = Math.min(quota, SURAH_AYAH_COUNTS[su - 1] - done);
      newAyahs.push({ surah: su, from: done + 1, to: done + take });
      quota -= take;
    }
  }
  // ── Ayah-level revision ──
  const sRecs = Object.values(surahs).filter(x => x.done > 0);
  const sReviewedToday = sRecs.filter(x => x.review?.rLast === today);
  const capAfterPages = Math.max(0, farCapRemaining - far.slice(0, farCapRemaining).length);
  const nearS: SurahReviewTask[] = [], farS: { t: SurahReviewTask; due: string }[] = [];
  for (const x of sRecs) {
    if (x.review?.rLast === today) continue;
    // Ayahs memorized today are not reviewed today; older ones of the same surah are.
    const segments = uncoveredRanges(x, progress, x.updatedOn === today ? x.todayStart : x.done);
    if (!segments.length) continue;
    const from = segments[0].from, to = segments[segments.length - 1].to;
    const near = daysBetween(x.updatedOn, today) <= plan.review.recentDays;
    const rev = surahReviewOf(plan, x);
    if (near) nearS.push({ surah: x.surah, from, to, near: true, segments });
    else if (rev.rNext <= today) farS.push({ t: { surah: x.surah, from, to, near: false, segments }, due: rev.rNext });
  }
  farS.sort((a, b) => a.due.localeCompare(b.due) || a.t.surah - b.t.surah);
  const surahReview = [...nearS.sort((a, b) => a.surah - b.surah), ...farS.slice(0, capAfterPages).map(x => x.t)];

  const currentSurah = ayahMode ? (open[0] ?? null) : null;
  const warmDone = currentSurah ? Math.min(effectiveSurahDone(currentSurah, surahs, progress), surahs[currentSurah]?.updatedOn === today ? surahs[currentSurah].todayStart : Infinity) : 0;
  const warmup = currentSurah && warmDone > 0 && Number.isFinite(warmDone) ? { surah: currentSurah, from: 1, to: warmDone } : null;

  return {
    date: today, unit: plan.unit, started, isStudyDay,
    newAyahs,
    newAyahTarget: ayahMode && isStudyDay ? Math.min(plan.newAyahsPerDay, newAyahsDoneToday + remainingAyahs) : 0,
    newAyahsDoneToday,
    currentSurah, nextSurah: ayahMode ? (open[1] ?? null) : null,
    // The warm-up is dropped when the same ayahs are already in today's surah review (no duplicates).
    warmup: isStudyDay && !surahReview.some(x => x.surah === currentSurah) ? warmup : null,
    surahReview: isStudyDay ? surahReview : [],
    surahsCompletedToday: Object.values(surahs).filter(x => x.completedOn === today).map(x => x.surah),
    newPages: isStudyDay && !ayahMode ? remaining.slice(0, newQuota) : [],
    recentReview: isStudyDay ? recent : [],
    farReview: isStudyDay ? far.slice(0, farCapRemaining) : [],
    remainingInGoal: ayahMode ? remainingAyahs : remaining.length,
    newTarget: isStudyDay && !ayahMode ? Math.min(plan.newPagesPerDay, newDoneToday + remaining.length) : 0,
    newDoneToday, reviewDoneToday: reviewDoneToday + sReviewedToday.length, farCapRemaining,
  };
}

/** Explicit optional extra practice after completing the assigned ward; the saved goal is unchanged. */
export function buildExtraMemorizationTasks(plan: MemorizationPlan, progress: Record<number, PageProgress>, today: string, surahs: Record<number, SurahProgress> = {}): Pick<DailyTasks, 'newAyahs' | 'newPages'> {
  const t = buildDailyTasks(plan, progress, today, surahs);
  const none = { newAyahs: [], newPages: [] };
  if (!isDayComplete(t)) return none;
  if (plan.unit === 'ayah') {
    const su = t.currentSurah;
    const take = Math.min(5, 40 - t.newAyahsDoneToday);
    if (!su || take <= 0) return none;
    const done = effectiveSurahDone(su, surahs, progress);
    return { newPages: [], newAyahs: [{ surah: su, from: done + 1, to: Math.min(SURAH_AYAH_COUNTS[su - 1], done + take) }] };
  }
  if (t.newDoneToday >= 10) return none;
  const page = goalPagesInOrder(plan).find(p => !progress[p]);
  return { newAyahs: [], newPages: page === undefined ? [] : [page] };
}

/** True when nothing is left for today (all of today's target done, or not a study day). */
export function isDayComplete(t: DailyTasks): boolean {
  return t.isStudyDay && t.newPages.length === 0 && t.newAyahs.length === 0 && t.recentReview.length === 0 && t.farReview.length === 0 && t.surahReview.length === 0
    && (t.newDoneToday + t.reviewDoneToday + t.newAyahsDoneToday > 0);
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
  ayahGoalTotal: number;
  ayahGoalDone: number;
  surahsDone: number;
  surahsTotal: number;
  dueToday: number;
  streak: number;
  lapses: number;
}

/** completedDays: YYYY-MM-DD dates where the student completed all of that day's tasks. */
export function summarize(plan: MemorizationPlan, progress: Record<number, PageProgress>, completedDays: string[], today: string, surahs: Record<number, SurahProgress> = {}): ProgressSummary {
  const goal = goalPagesInOrder(plan);
  const done = goal.filter(p => progress[p]).length;
  const t = buildDailyTasks(plan, progress, today, surahs);
  const goalSurahs = goalSurahsInOrder(plan);
  const ayahTotal = goalSurahs.reduce((n, s) => n + SURAH_AYAH_COUNTS[s - 1], 0);
  const ayahDone = goalSurahs.reduce((n, s) => n + effectiveSurahDone(s, surahs, progress), 0);
  const set = new Set(completedDays);
  let streak = 0;
  // Count back from today (or yesterday if today isn't finished yet), skipping non-study days.
  let d = set.has(today) ? today : addDaysToIsoDate(today, -1);
  for (let i = 0; i < 400; i++) {
    if (!plan.studyDays.includes(weekday(d))) { d = addDaysToIsoDate(d, -1); continue; }
    if (!set.has(d)) break;
    streak++; d = addDaysToIsoDate(d, -1);
  }
  const ayahMode = plan.unit === 'ayah';
  return {
    memorized: Object.keys(progress).length, goalTotal: goal.length, goalDone: done,
    percent: ayahMode ? (ayahTotal ? Math.round((ayahDone / ayahTotal) * 100) : 0) : (goal.length ? Math.round((done / goal.length) * 100) : 0),
    ayahGoalTotal: ayahTotal, ayahGoalDone: ayahDone,
    surahsDone: goalSurahs.filter(s => effectiveSurahDone(s, surahs, progress) === SURAH_AYAH_COUNTS[s - 1]).length,
    surahsTotal: goalSurahs.length,
    dueToday: t.recentReview.length + t.farReview.length + t.surahReview.length, streak,
    lapses: Object.values(progress).reduce((s, x) => s + x.lapses, 0),
  };
}

export const RATING_LABELS_AR: Record<Rating, string> = { good: 'متقن', hard: 'فيه تردد', forgot: 'نسيت' };
export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
