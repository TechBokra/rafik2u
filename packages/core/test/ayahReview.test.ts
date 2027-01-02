import { describe, expect, it } from 'vitest';
import {
  buildDailyTasks, buildSessionWrites, defaultPlan, inventoryPages, isDayComplete, newSessionId, reviewSurah, surahReviewOf, surahsFromDocs, uncoveredRange,
  type MemorizationPlan, type PageProgress, type SurahProgress,
} from '../src';

const plan = (o: Partial<MemorizationPlan> = {}): MemorizationPlan =>
  defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 6, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });
const S = (surah: number, done: number, updatedOn: string, o: Partial<SurahProgress> = {}): SurahProgress =>
  ({ surah, done, startedOn: updatedOn, updatedOn, todayStart: 0, completedOn: null, ...o });
const sid = () => newSessionId();
const D = '2026-12-10';

describe('ayah-level revision (0.3.1)', () => {
  it('a completed short surah on an incomplete page is reviewed (An-Nas on page 604)', () => {
    const surahs = { 114: S(114, 6, '2026-12-08', { completedOn: '2026-12-08' }) };
    const t = buildDailyTasks(plan(), {}, D, surahs);
    expect(t.surahReview).toMatchObject([{ surah: 114, from: 1, to: 6, near: true }]); // within recentDays (5)
    expect(t.recentReview).toEqual([]); expect(t.farReview).toEqual([]);        // page 604 not tracked yet
  });
  it('a partially memorized page is reviewed through its surah unit', () => {
    const t = buildDailyTasks(plan({ direction: 'forward', scope: { fromPage: 582, toPage: 583 } }), {}, D, { 78: S(78, 12, '2026-12-09') });
    expect(t.surahReview).toMatchObject([{ surah: 78, from: 1, to: 12, near: true }]);
  });
  it('after the recent window it becomes spaced review on its own schedule', () => {
    const p = plan();
    const x = S(114, 6, '2026-11-20', { completedOn: '2026-11-20' });
    expect(surahReviewOf(p, x).rNext).toBe('2026-11-21'); // default: one interval after memorizing
    expect(buildDailyTasks(p, {}, D, { 114: x }).surahReview).toMatchObject([{ surah: 114, from: 1, to: 6, near: false }]);
    const reviewed = reviewSurah(p, x, 'good', D);
    expect(reviewed.review).toMatchObject({ rStage: 1, rLast: D, rCount: 1, rLapses: 0, rNext: '2026-12-13' });
    expect(buildDailyTasks(p, {}, D, { 114: reviewed }).surahReview).toEqual([]);            // reviewed today
    expect(buildDailyTasks(p, {}, '2026-12-12', { 114: reviewed }).surahReview).toEqual([]); // not due yet
    expect(buildDailyTasks(p, {}, '2026-12-13', { 114: reviewed }).surahReview).toHaveLength(1);
    expect(reviewSurah(p, reviewed, 'forgot', '2026-12-13').review).toMatchObject({ rStage: 0, rLapses: 1 });
    expect(reviewSurah(p, reviewed, 'hard', '2026-12-13').review).toMatchObject({ rStage: 1, rLapses: 0 });
  });
  it('no duplicates: ayahs on tracked pages are left to page review', () => {
    const p = plan();
    const pages: Record<number, PageProgress> = {};
    for (const x of inventoryPages(p, [604], {}, '2026-12-01')) pages[x.page] = x;
    // 112–114 all sit on page 604 → nothing left for surah review.
    const surahs = { 114: S(114, 6, '2026-12-05', { completedOn: '2026-12-05' }), 113: S(113, 5, '2026-12-05', { completedOn: '2026-12-05' }) };
    expect(buildDailyTasks(p, pages, D, surahs).surahReview).toEqual([]);
    // Al-Baqarah 1–7 spans pages 2–3: with page 2 tracked, only the ayahs on page 3 remain.
    const pb = plan({ direction: 'forward', scope: { fromPage: 2, toPage: 49 } });
    const pg2: Record<number, PageProgress> = {}; for (const x of inventoryPages(pb, [2], {}, '2026-12-01')) pg2[x.page] = x;
    expect(uncoveredRange(S(2, 7, '2026-12-09'), pg2)).toEqual({ surah: 2, from: 6, to: 7 });
  });
  it('ayahs memorized today are not reviewed today; older ones of the same surah are', () => {
    const s = S(78, 10, D, { startedOn: '2026-12-08', todayStart: 6 });
    const t = buildDailyTasks(plan({ direction: 'forward', scope: { fromPage: 582, toPage: 583 } }), {}, D, { 78: s });
    expect(t.surahReview).toMatchObject([{ surah: 78, from: 1, to: 6, near: true }]);
    expect(buildDailyTasks(plan(), {}, D, { 114: S(114, 3, D) }).surahReview).toEqual([]);
  });
  it('far surah reviews share the daily review cap with pages', () => {
    const p = plan({ review: { ...plan().review, maxReviewPerDay: 2 } });
    const surahs = { 114: S(114, 6, '2026-11-01'), 113: S(113, 5, '2026-11-01'), 109: S(109, 6, '2026-11-01') };
    expect(buildDailyTasks(p, {}, D, surahs).surahReview).toHaveLength(2);
  });
  it('session: rating a surah unit writes its review, counts toward the day and clears it for today', () => {
    const p = plan();
    const surahs = { 114: S(114, 6, '2026-11-20', { completedOn: '2026-11-20' }) };
    const w = buildSessionWrites(p, {}, D, { memorized: [], ratings: {}, surahRatings: { 114: 'good' } }, 'web', sid(), undefined, surahs);
    expect(w.surahs).toHaveLength(1);
    expect(w.surahs[0]).toMatchObject({ surah: 114, done: 6, updatedOn: '2026-11-20', review: { rStage: 1, rLast: D, rCount: 1 } });
    expect(w.session.surahRatings).toEqual({ '114': 'good' });
    expect(w.day.reviewDone).toBe(1);
    const after = surahsFromDocs(w.surahs as unknown as Record<string, unknown>[]);
    expect(after[114].review?.rLast).toBe(D);
    expect(buildDailyTasks(p, {}, D, after).surahReview).toEqual([]);   // reviewed for today
    expect(buildDailyTasks(p, {}, D, after).reviewDoneToday).toBe(1);
  });
  it('session: rejects surah ratings that are not due, and new + review of the same surah in one save', () => {
    const p = plan();
    expect(() => buildSessionWrites(p, {}, D, { memorized: [], ratings: {}, surahRatings: { 113: 'good' } }, 'web', sid(), undefined, {})).toThrow();
    const s = { 114: S(114, 3, '2026-12-09') };
    expect(() => buildSessionWrites(p, {}, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 4, to: 6 }], surahRatings: { 114: 'good' } }, 'web', sid(), undefined, s)).toThrow();
  });
  it('memorizing more ayahs keeps the existing review history', () => {
    const p = plan({ newAyahsPerDay: 3 });
    const prev = reviewSurah(p, S(78, 3, '2026-11-20'), 'good', '2026-12-01');
    const w = buildSessionWrites({ ...p, direction: 'forward', scope: { fromPage: 582, toPage: 583 } }, {}, D,
      { memorized: [], ratings: {}, ayahs: [{ surah: 78, from: 4, to: 6 }] }, 'web', sid(), undefined, { 78: prev });
    expect(w.surahs[0].review).toEqual(prev.review);
    expect(w.surahs[0].done).toBe(6);
  });
  it('documents written before 0.3.1 (no review map) still load and default sensibly', () => {
    const x = surahsFromDocs([{ surah: 114, done: 6, startedOn: '2026-12-01', updatedOn: '2026-12-01', todayStart: 0, completedOn: '2026-12-01' }]);
    expect(x[114].review).toBeUndefined();
    expect(surahReviewOf(plan(), x[114])).toEqual({ rStage: 0, rNext: '2026-12-02', rLast: null, rCount: 0, rLapses: 0 });
  });
});
