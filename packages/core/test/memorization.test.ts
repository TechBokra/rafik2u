import { describe, expect, it } from 'vitest';
import {
  buildDailyTasks, buildSessionWrites, defaultPlan, memorizePage, reviewPage, summarize,
  validatePlan, goalPagesInOrder, weekday, progressFromDocs, planFromDoc, SERVER,
  type PageProgress,
} from '../src';

const plan = defaultPlan('2026-12-06', { scope: { fromPage: 600, toPage: 604 }, direction: 'backward', newPagesPerDay: 1, studyDays: [0, 1, 2, 3, 4, 5, 6] });
const map = (xs: PageProgress[]) => Object.fromEntries(xs.map(x => [x.page, x]));

describe('plan validation', () => {
  it('accepts the default plan', () => expect(validatePlan(defaultPlan('2026-12-10'))).toEqual([]));
  it('rejects bad ranges, pace, days and intervals', () => {
    expect(validatePlan({ ...plan, scope: { fromPage: 10, toPage: 5 } }).length).toBe(1);
    expect(validatePlan({ ...plan, scope: { fromPage: 0, toPage: 605 } }).length).toBe(1);
    expect(validatePlan({ ...plan, newPagesPerDay: 9 }).length).toBe(1);
    expect(validatePlan({ ...plan, studyDays: [] }).length).toBe(1);
    expect(validatePlan({ ...plan, review: { ...plan.review, intervalsDays: [3, 1] } }).length).toBe(1);
  });
});

describe('daily tasks', () => {
  it('orders goal pages by direction', () => {
    expect(goalPagesInOrder(plan)).toEqual([604, 603, 602, 601, 600]);
    expect(goalPagesInOrder({ ...plan, direction: 'forward' })).toEqual([600, 601, 602, 603, 604]);
  });
  it('day 1: one new page, nothing to review', () => {
    const t = buildDailyTasks(plan, {}, '2026-12-06');
    expect(t.newPages).toEqual([604]);
    expect(t.recentReview).toEqual([]);
    expect(t.farReview).toEqual([]);
  });
  it('recent pages are reviewed daily, and a page reviewed today drops off', () => {
    const p604 = memorizePage(plan, 604, '2026-12-06');
    let t = buildDailyTasks(plan, map([p604]), '2026-12-07');
    expect(t.newPages).toEqual([603]);
    expect(t.recentReview).toEqual([604]);
    const reviewed = reviewPage(plan, p604, 'good', '2026-12-07');
    t = buildDailyTasks(plan, map([reviewed]), '2026-12-07');
    expect(t.recentReview).toEqual([]);
  });
  it('spaced far review: due pages outside the recent window, capped and overdue first', () => {
    const tight = { ...plan, review: { ...plan.review, recentDays: 0, maxReviewPerDay: 2 } };
    const a = { ...memorizePage(tight, 604, '2026-11-01'), nextReview: '2026-12-01' };
    const b = { ...memorizePage(tight, 603, '2026-11-01'), nextReview: '2026-12-05' };
    const c = { ...memorizePage(tight, 602, '2026-11-01'), nextReview: '2026-12-03' };
    const d = { ...memorizePage(tight, 601, '2026-11-01'), nextReview: '2026-12-30' };
    expect(buildDailyTasks(tight, map([a, b, c, d]), '2026-12-10').farReview).toEqual([604, 602]);
  });
  it('cycle far review covers every older page once per cycle', () => {
    const cyc = { ...plan, scope: { fromPage: 1, toPage: 20 }, review: { ...plan.review, recentDays: 0, farMethod: 'cycle' as const, cycleDays: 4, maxReviewPerDay: 40 } };
    const items = map(Array.from({ length: 8 }, (_, i) => ({ ...memorizePage(cyc, i + 1, '2026-11-01'), lastReviewed: '2026-12-05' })));
    const seen: number[] = [];
    for (let d = 6; d <= 9; d++) seen.push(...buildDailyTasks(cyc, items, `2026-12-0${d}`).farReview);
    expect([...seen].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it('non-study days have no tasks', () => {
    const p = { ...plan, studyDays: [0] };
    expect(weekday('2026-12-10')).toBe(4);
    const t = buildDailyTasks(p, {}, '2026-12-10');
    expect(t.isStudyDay).toBe(false);
    expect(t.newPages).toEqual([]);
  });
});

describe('review scheduling', () => {
  const base = memorizePage(plan, 604, '2026-12-01');
  it('new page is first due after the first interval', () => expect(base.nextReview).toBe('2026-12-02'));
  it('good advances, hard halves the interval, forgot resets and counts a lapse', () => {
    const g = reviewPage(plan, { ...base, stage: 1 }, 'good', '2026-12-10');
    expect(g.stage).toBe(2); expect(g.nextReview).toBe('2026-12-17');
    const h = reviewPage(plan, { ...base, stage: 2 }, 'hard', '2026-12-10');
    expect(h.stage).toBe(2); expect(h.nextReview).toBe('2026-12-14');
    const f = reviewPage(plan, { ...base, stage: 3 }, 'forgot', '2026-12-10');
    expect(f.stage).toBe(0); expect(f.lapses).toBe(1); expect(f.nextReview).toBe('2026-12-11');
  });
});

describe('session writes', () => {
  const p604 = memorizePage(plan, 604, '2026-12-06');
  it('builds page, session and day documents for today', () => {
    const w = buildSessionWrites(plan, map([p604]), '2026-12-07', { memorized: [603], ratings: { 604: 'good' } }, 'web');
    expect(w.pages.map(p => p.page).sort()).toEqual([603, 604]);
    expect(w.pages.every(p => p.updatedAt === SERVER)).toBe(true);
    expect(w.session).toMatchObject({ date: '2026-12-07', kind: 'daily', newPages: [603], ratings: { '604': 'good' }, client: 'web' });
    expect(w.day).toMatchObject({ newDone: 1, reviewDone: 1, completed: true });
  });
  it('partial sessions are not marked completed', () => {
    const w = buildSessionWrites(plan, map([p604]), '2026-12-07', { memorized: [603], ratings: {} }, 'android');
    expect(w.day.completed).toBe(false);
  });
  it('refuses pages that are not on today\'s list', () => {
    expect(() => buildSessionWrites(plan, map([p604]), '2026-12-07', { memorized: [1], ratings: {} }, 'web')).toThrow();
    expect(() => buildSessionWrites(plan, map([p604]), '2026-12-07', { memorized: [], ratings: { 500: 'good' } }, 'web')).toThrow();
    expect(() => buildSessionWrites(plan, {}, '2026-12-07', { memorized: [], ratings: {} }, 'web')).toThrow();
  });
});

describe('summary and parsing', () => {
  it('computes goal progress and a streak that skips non-study days', () => {
    const p = { ...plan, studyDays: [0, 1, 2, 3, 4] }; // Sun–Thu
    const items = map([memorizePage(p, 604, '2026-12-01'), memorizePage(p, 603, '2026-12-02')]);
    // 2026-12-10 Thu; completed Tue 8, Wed 9, plus Sun 6, Mon 7; Fri/Sat skipped; Thu 3 done too
    const s = summarize(p, items, ['2026-12-03', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'], '2026-12-10');
    expect(s.goalDone).toBe(2); expect(s.goalTotal).toBe(5); expect(s.percent).toBe(40);
    expect(s.streak).toBe(5);
  });
  it('parses docs defensively', () => {
    expect(Object.keys(progressFromDocs([{ page: 3, stage: 1 }, { page: 999 }, { page: 'x' }]))).toEqual(['3']);
    expect(planFromDoc(undefined)).toBeNull();
    expect(planFromDoc({ ...plan } as unknown as Record<string, unknown>)).toEqual(plan);
  });
});
