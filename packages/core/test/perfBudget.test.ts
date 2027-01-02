import { describe, expect, it } from 'vitest';
import { buildDailyTasks, buildExtraMemorizationTasks, defaultPlan, summarize, type PageProgress, type SurahProgress } from '../src';

// RAFIQ-14 E: measure the scheduling work done on every Today/Progress render (Omar reported slow navigation).
// Budgets are generous on purpose (CI machines vary); the printed numbers are the evidence.
function snapshot(pages: number) {
  const progress: Record<number, PageProgress> = {};
  for (let p = 1; p <= pages; p++) progress[p] = { page: p, origin: 'new', stage: 2, memorizedAt: '2026-06-01', lastReviewed: '2026-12-01', nextReview: '2026-12-11', reviews: 4, lapses: 0, ease: 2.5, interval: 7 } as unknown as PageProgress;
  const surahs: Record<number, SurahProgress> = { 114: { surah: 114, done: 3, startedOn: '2026-12-11', updatedOn: '2026-12-11', todayStart: 0, completedOn: null } };
  return { progress, surahs };
}
function time(fn: () => unknown, n = 50) { const t0 = performance.now(); for (let i = 0; i < n; i++) fn(); return (performance.now() - t0) / n; }

describe('render-time scheduling cost', () => {
  for (const [label, pages, unit] of [['Omar: ayah plan, new learner', 0, 'ayah'], ['typical: 100 pages', 100, 'page'], ['advanced: 600 pages', 600, 'page']] as const) {
    it(label, () => {
      const plan = defaultPlan('2026-12-01', { unit, scope: unit === 'ayah' ? { fromPage: 582, toPage: 604 } : { fromPage: 1, toPage: 604 } });
      const { progress, surahs } = snapshot(pages);
      const day = time(() => buildDailyTasks(plan, progress, '2026-12-11', surahs));
      // TodayHome today: buildDailyTasks + summarize (which calls it again) + buildExtraMemorizationTasks (again).
      const home = time(() => { buildDailyTasks(plan, progress, '2026-12-11', surahs); summarize(plan, progress, [], '2026-12-11', surahs); buildExtraMemorizationTasks(plan, progress, '2026-12-11', surahs); });
      console.log(`[perf] ${label}: buildDailyTasks ${day.toFixed(2)} ms · Today screen scheduling ${home.toFixed(2)} ms`);
      expect(home).toBeLessThan(250);
    });
  }
});
