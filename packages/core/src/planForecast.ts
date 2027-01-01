/**
 * Plan catch-up and finish date (Omar 0.7), ported from Mahyay's hifz engine (M06): the same three rules
 * after a missed study day — extend (finish later), spread (up to half a dose extra per study day), rest (make
 * it up on rest days, up to one dose). Works on the exact ledger: learned ayahs are facts, nothing is simulated
 * backwards. Units are ayahs for ayah plans and pages for page plans.
 */
import { ayahRangeFromPage, countAyahRanges, intersectAyahRanges, subtractAyahRanges, type AyahIdRange } from './ayahRanges';
import { type CatchUp, type MemorizationPlan, daysBetween, goalPagesInOrder, weekday } from './memorization';

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const CATCH_UP_AR: Record<CatchUp, { title: string; sub: string }> = {
  extend: { title: 'أؤخّر موعد الإتمام', sub: 'يبقى مقدار كل يوم كما هو، ويتأخر موعد الإتمام بقدر ما فات' },
  spread: { title: 'أوزّع ما فاتني على الأيام التالية', sub: 'يزيد ورد أيام الحفظ التالية بحد أقصى نصف المقدار اليومي' },
  rest: { title: 'أعوّضه في أيام الراحة', sub: 'أيام الراحة تصير أيام تعويض، بحد أقصى مقدار يوم' },
};
export interface PlanProgress {
  /** Units in the plan scope (ayahs or pages). */ total: number;
  /** Units already learned (any time). */ done: number;
  /** Units learned on each date since the plan started (date → units). */ byDate: Record<string, number>;
}
const dose = (p: MemorizationPlan) => p.unit === 'ayah' ? p.newAyahsPerDay : p.newPagesPerDay;
const study = (p: MemorizationPlan, d: string) => d >= p.startDate && p.studyDays.includes(weekday(d));

/** Backlog in units before `today`: scheduled study days since the start × dose, minus what was learned, capped by what is left. */
export function planDebt(p: MemorizationPlan, prog: PlanProgress, today: string): number {
  const left = prog.total - prog.done;
  if (left <= 0 || today <= p.startDate) return 0;
  let expected = 0, learned = 0;
  for (let d = p.startDate; d < today; d = addDays(d, 1)) { if (study(p, d)) expected += dose(p); learned += prog.byDate[d] ?? 0; }
  return Math.max(0, Math.min(left, expected - learned));
}
/** New units for one day under the plan's catch-up rule. */
export function dayQuota(p: MemorizationPlan, day: string, debt: number): number {
  const n = dose(p), rule: CatchUp = p.catchUp ?? 'extend';
  if (day < p.startDate) return 0;
  if (!study(p, day)) return rule === 'rest' ? Math.min(debt, n) : 0;
  return rule === 'spread' ? n + Math.min(debt, Math.floor(n / 2)) : n;
}
/** Expected finish date if every assignment from today on is done (today's counts only if not done yet). */
export function planFinish(p: MemorizationPlan, prog: PlanProgress, today: string): { date: string; debt: number; today: number } {
  let left = prog.total - prog.done, debt = planDebt(p, prog, today);
  const learnedToday = prog.byDate[today] ?? 0;
  const q0 = dayQuota(p, today, debt);
  if (left <= 0) return { date: today, debt: 0, today: 0 };
  let date = today;
  for (let i = 0; i < 40000 && left > 0; i++) {
    const q = i === 0 ? Math.max(0, q0 - learnedToday) : dayQuota(p, date, debt);
    const take = Math.min(left, q);
    left -= take; debt = Math.max(0, debt - Math.max(0, take - (study(p, date) ? dose(p) : 0)));
    if (left > 0) date = addDays(date, 1);
  }
  return { date, debt: planDebt(p, prog, today), today: q0 };
}
/** Progress of a plan from learned ayah ranges and the exact ledger's learned dates. */
export function planProgressFromLearned(p: MemorizationPlan, scope: readonly AyahIdRange[], learned: readonly { range: AyahIdRange; date: string }[]): PlanProgress {
  const byDate: Record<string, number> = {};
  if (p.unit === 'ayah') {
    let done = 0;
    for (const x of learned) { const n = countAyahRanges(intersectAyahRanges([x.range], scope)); done += n; if (x.date >= p.startDate) byDate[x.date] = (byDate[x.date] ?? 0) + n; }
    return { total: countAyahRanges(scope), done, byDate };
  }
  // Page plans: a page counts once all its ayahs are learned, on the date of its last learned ayah.
  const pages = goalPagesInOrder(p);
  let done = 0;
  for (const pg of pages) {
    const need = [ayahRangeFromPage(pg)];
    let last = '', have: AyahIdRange[] = [];
    for (const x of learned) { const hit = intersectAyahRanges([x.range], need); if (countAyahRanges(hit)) { have = [...have, ...hit]; if (x.date > last) last = x.date; } }
    if (countAyahRanges(subtractAyahRanges(need, have)) === 0) { done++; if (last >= p.startDate) byDate[last] = (byDate[last] ?? 0) + 1; }
  }
  return { total: pages.length, done, byDate };
}
export const daysUntil = (today: string, date: string) => daysBetween(today, date);
