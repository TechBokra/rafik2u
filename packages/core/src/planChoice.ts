/**
 * Owner, 2 Jan 2027: three goals shown from the start — start memorizing, continue (memorization + review),
 * and تعهّد for those who finished — each over a scope chosen as in Mahyay: juz 'Amma, juz Tabarak, chosen
 * juz, chosen surahs, or the whole Quran. Pure helpers shared by web and mobile.
 */
import { ayahRangeFromSurah, normalizeAyahRanges, type AyahIdRange } from './ayahRanges';
import { coveringScope, goalPagesInOrder, goalSurahsInOrder as goalSurahsOf, juzAyahIdRange, type Direction, type MemorizationPlan } from './memorization';
import { SURAH_AYAH_COUNTS, TOTAL_AYAH_IDS } from './quranIndex';

export type PlanGoal = 'start' | 'continue' | 'revise';
export const PLAN_GOALS_AR: Record<PlanGoal, { title: string; sub: string; icon: string }> = {
  start: { title: 'أبدأ الحفظ', sub: 'أحفظ من جديد: جزءًا أو سورًا أو القرآن كله', icon: '🌱' },
  continue: { title: 'أتابع حفظي وأراجعه', sub: 'أحفظ شيئًا بالفعل: أحدّده، ثم أكمل الحفظ مع مراجعة ما حفظت', icon: '📘' },
  revise: { title: 'أتعهّد ما حفظت', sub: 'لمن ختم أو أتمّ جزءًا: مراجعة يومية ثابتة بلا حفظ جديد', icon: '🔁' },
};
export type ScopeKind = 'amma' | 'tabarak' | 'juzs' | 'surahs' | 'all';
export interface ScopeChoice { kind: ScopeKind; juzs: number[]; surahs: number[]; direction?: Direction }
export const SCOPE_KIND_AR: Record<ScopeKind, string> = { amma: 'جزء عمّ', tabarak: 'جزء تبارك', juzs: 'أجزاء أختارها', surahs: 'سور أختارها', all: 'القرآن كاملًا' };

export function scopeChoiceValid(c: ScopeChoice): boolean {
  if (c.kind === 'juzs') return c.juzs.length > 0;
  if (c.kind === 'surahs') return c.surahs.length > 0;
  return true;
}
/** Exact ayahs of a choice (used to declare what is already memorized, or what is kept by تعهّد). */
export function scopeChoiceRanges(c: ScopeChoice): AyahIdRange[] {
  switch (c.kind) {
    case 'amma': return [juzAyahIdRange(30)];
    case 'tabarak': return [juzAyahIdRange(29)];
    case 'juzs': return normalizeAyahRanges(c.juzs.map(juzAyahIdRange));
    case 'surahs': return normalizeAyahRanges(c.surahs.map(s => ayahRangeFromSurah({ surah: s, from: 1, to: SURAH_AYAH_COUNTS[s - 1] })));
    default: return [{ fromId: 1, toId: TOTAL_AYAH_IDS }];
  }
}
/** Plan fields for a choice. Memorize: ayah by ayah for 'Amma/Tabarak/surahs, page by page for juz and the whole Quran. */
export function scopeChoicePlan(c: ScopeChoice, goal: PlanGoal): Partial<MemorizationPlan> {
  const clear = { juzs: undefined, surahs: undefined } as Partial<MemorizationPlan>;
  let p: Partial<MemorizationPlan>;
  switch (c.kind) {
    case 'amma': p = { ...clear, unit: 'ayah', scope: { fromPage: 582, toPage: 604 }, direction: c.direction ?? 'backward' }; break;
    case 'tabarak': p = { ...clear, unit: 'ayah', scope: { fromPage: 562, toPage: 581 }, direction: c.direction ?? 'forward' }; break;
    case 'juzs': { const x = { ...clear, juzs: [...c.juzs].sort((a, b) => a - b), direction: c.direction ?? 'forward' } as MemorizationPlan; p = { ...x, unit: 'page', scope: coveringScope(x) }; break; }
    case 'surahs': { const x = { ...clear, surahs: [...c.surahs].sort((a, b) => a - b), direction: c.direction ?? (c.surahs.every(s => s >= 78) ? 'backward' : 'forward') } as MemorizationPlan; p = { ...x, unit: 'ayah', scope: coveringScope(x) }; break; }
    default: p = { ...clear, unit: 'page', scope: { fromPage: 1, toPage: 604 }, direction: c.direction ?? 'forward' };
  }
  if (goal === 'revise') return { ...p, unit: 'page', mode: 'revise' };
  return { ...p, mode: 'memorize', revisePagesPerDay: undefined };
}
/** Pages a choice touches. */
export function pagesInChoice(c: ScopeChoice): number {
  return goalPagesInOrder({ ...(scopeChoicePlan(c, 'revise') as MemorizationPlan) }).length;
}
/** Days for one round of تعهّد over the scope. */
export function reviseRoundDays(pages: number, pagesPerDay: number, studyDaysPerWeek: number): number {
  if (pagesPerDay < 1 || studyDaysPerWeek < 1) return 0;
  return Math.ceil(Math.ceil(pages / pagesPerDay) * 7 / studyDaysPerWeek);
}
/** Strip undefined keys so stored plans never carry them (Firestore rejects undefined). */
export function cleanPlan(p: MemorizationPlan): MemorizationPlan {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) as unknown as MemorizationPlan;
}
/** The choice a stored plan corresponds to (for editing). */
export function choiceOfPlan(p: MemorizationPlan): ScopeChoice {
  const d = p.direction;
  if (p.surahs?.length) return { kind: 'surahs', juzs: [], surahs: [...p.surahs], direction: d };
  if (p.juzs?.length) return { kind: 'juzs', juzs: [...p.juzs], surahs: [], direction: d };
  if (p.scope.fromPage === 582 && p.scope.toPage === 604) return { kind: 'amma', juzs: [], surahs: [], direction: d };
  if (p.scope.fromPage === 562 && p.scope.toPage === 581) return { kind: 'tabarak', juzs: [], surahs: [], direction: d };
  if (p.scope.fromPage === 1 && p.scope.toPage === 604) return { kind: 'all', juzs: [], surahs: [], direction: d };
  // Older page-range plans (e.g. al-Baqara preset): show as the surahs fully inside.
  const x = { ...p, surahs: undefined, juzs: undefined } as MemorizationPlan;
  const su = goalSurahsOf(x);
  return su.length ? { kind: 'surahs', juzs: [], surahs: su, direction: d } : { kind: 'all', juzs: [], surahs: [], direction: d };
}
