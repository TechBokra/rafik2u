import { describe, expect, it } from 'vitest';
import {
  ayahIdOf, buildDailyTasks, defaultPlan, inventoryPages, pageOfId, uncoveredRange, uncoveredRanges,
  type MemorizationPlan, type PageProgress, type SurahProgress,
} from '../src';

const D = '2026-12-10';
const plan = (o: Partial<MemorizationPlan> = {}): MemorizationPlan =>
  defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 6, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });
const S = (surah: number, done: number, updatedOn: string, o: Partial<SurahProgress> = {}): SurahProgress =>
  ({ surah, done, startedOn: updatedOn, updatedOn, todayStart: 0, completedOn: null, ...o });
const tracked = (...pages: number[]) => Object.fromEntries(inventoryPages(plan(), pages, {}, '2026-11-01').map(p => [p.page, p])) as Record<number, PageProgress>;
const ayahsOf = (segs: { surah: number; from: number; to: number }[]) => segs.flatMap(x => Array.from({ length: x.to - x.from + 1 }, (_, i) => ayahIdOf(x.surah, x.from + i)));

describe('disjoint uncovered ranges (0.3.2)', () => {
  it('a tracked page between two ranges splits the unit; its ayahs are not assigned twice', () => {
    // Al-Baqarah 1–24 memorized by ayah; page 3 (2:6–16) is tracked as a page.
    expect([pageOfId(ayahIdOf(2, 5)), pageOfId(ayahIdOf(2, 6)), pageOfId(ayahIdOf(2, 16)), pageOfId(ayahIdOf(2, 17))]).toEqual([2, 3, 3, 4]);
    const segs = uncoveredRanges(S(2, 24, '2026-12-09'), tracked(3));
    expect(segs).toEqual([{ surah: 2, from: 1, to: 5 }, { surah: 2, from: 17, to: 24 }]);
    // The deprecated bounds-only helper still reports 1–24 — that is why it must not be used for assignment.
    expect(uncoveredRange(S(2, 24, '2026-12-09'), tracked(3))).toEqual({ surah: 2, from: 1, to: 24 });
  });
  it('several tracked pages produce several segments; none overlaps a tracked page', () => {
    const pages = tracked(3, 5);
    const s = S(2, 40, '2026-12-09');
    const segs = uncoveredRanges(s, pages);
    expect(segs.length).toBe(3);
    for (const id of ayahsOf(segs)) expect(pages[pageOfId(id)]).toBeUndefined();
    // Together, segments + tracked pages cover 1..done exactly once.
    const covered = new Set(ayahsOf(segs));
    for (let a = 1; a <= 40; a++) {
      const onTracked = !!pages[pageOfId(ayahIdOf(2, a))];
      expect(covered.has(ayahIdOf(2, a)) !== onTracked).toBe(true);
    }
  });
  it('daily tasks carry the exact segments, and page review covers the page between them (no duplicates)', () => {
    const pages = tracked(3);
    const surahs = { 2: S(2, 24, '2026-12-09') };
    const t = buildDailyTasks(plan({ direction: 'forward', scope: { fromPage: 1, toPage: 49 } }), pages, D, surahs);
    expect(t.surahReview).toHaveLength(1);
    expect(t.surahReview[0].segments).toEqual([{ surah: 2, from: 1, to: 5 }, { surah: 2, from: 17, to: 24 }]);
    const pageAyahs = new Set([...t.recentReview, ...t.farReview].flatMap(p => Array.from({ length: 300 }, (_, i) => i + 1).map(a => ayahIdOf(2, a)).filter(id => pageOfId(id) === p)));
    for (const id of ayahsOf(t.surahReview[0].segments)) expect(pageAyahs.has(id)).toBe(false);
  });
  it('today\'s new ayahs are excluded per segment when the surah was worked on today', () => {
    const surahs = { 2: S(2, 24, D, { todayStart: 20 }) }; // 21–24 memorized today
    const t = buildDailyTasks(plan({ direction: 'forward', scope: { fromPage: 1, toPage: 49 } }), tracked(3), D, surahs);
    expect(t.surahReview[0].segments).toEqual([{ surah: 2, from: 1, to: 5 }, { surah: 2, from: 17, to: 20 }]);
  });
  it('when every memorized ayah is on tracked pages there is no surah unit', () => {
    expect(uncoveredRanges(S(2, 16, '2026-12-09'), tracked(2, 3))).toEqual([]);
  });
});
