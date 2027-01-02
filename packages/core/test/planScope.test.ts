import { describe, expect, it } from 'vitest';
import { coveringScope, defaultPlan, exactPolicyForPlan, goalPagesInOrder, goalSurahsInOrder, juzPageRange, ledgerWard, planScopeRanges, planFromDoc, validatePlan, countAyahRanges, emptyExactLedger, type MemorizationPlan } from '../src';
import { juzPages, loadQuran } from '@rafiq/quran-text';
import data from '../../quran-text/data/quran-hafs.json';

const base = (p: Partial<MemorizationPlan>): MemorizationPlan => ({ ...defaultPlan('2027-01-02'), studyDays: [0, 1, 2, 3, 4, 5, 6], ...p });
describe('plan scope and modes (owner, 2 Jan 2027, from Mahyay)', () => {
  it('juz page ranges match the Mushaf index', () => { loadQuran(data as never); for (let j = 1; j <= 30; j++) expect(juzPageRange(j)).toEqual(juzPages(j)); });
  it('chosen juz: pages in direction, covering scope', () => {
    const p = base({ unit: 'page', juzs: [30, 2], direction: 'forward' });
    const pages = goalPagesInOrder(p);
    expect(pages[0]).toBe(22); expect(pages.at(-1)).toBe(604); expect(pages).toHaveLength(20 + 23);
    expect(coveringScope(p)).toEqual({ fromPage: 22, toPage: 604 });
    expect(validatePlan(p)).toEqual([]);
  });
  it('chosen surahs: ayah scope, order by direction', () => {
    const p = base({ unit: 'ayah', surahs: [67, 18, 36], direction: 'backward' });
    expect(goalSurahsInOrder(p)).toEqual([67, 36, 18]);
    expect(countAyahRanges(planScopeRanges(p))).toBe(30 + 110 + 83);
    const pol = exactPolicyForPlan(p, '2027-01-02');
    expect(pol.newAyahLimit).toBe(p.newAyahsPerDay);
    const w = ledgerWard({ progress: {}, surahs: {} }, emptyExactLedger(), '2027-01-02', pol);
    expect(w.newAyahs[0].surah).toBe(67);
  });
  it('revise (تعهّد): no new memorization, reviews only inside the scope, about N pages a day', () => {
    const p = base({ mode: 'revise', unit: 'page', juzs: [30], revisePagesPerDay: 5 });
    expect(validatePlan(p)).toEqual([]);
    const pol = exactPolicyForPlan(p, '2027-01-02');
    expect(pol.newAyahLimit).toBe(0); expect(pol.orderedPages).toBeUndefined();
    const everything = { memorizedInventory: { version: 1 as const, bits: '1'.repeat(6236) }, progress: {}, surahs: {} };
    const w = ledgerWard(everything, emptyExactLedger(), '2027-01-02', pol);
    expect(w.newAyahs).toEqual([]);
    expect(w.reviews.every(r => r.surah >= 78)).toBe(true);
    const n = w.reviews.reduce((k, r) => k + r.to - r.from + 1, 0);
    expect(n).toBeGreaterThan(5 * 15); expect(n).toBeLessThan(5 * 30);
    expect(validatePlan({ ...p, revisePagesPerDay: undefined })).not.toEqual([]);
  });
  it('round-trips through the stored document and rejects bad lists', () => {
    const p = base({ mode: 'revise', juzs: [1, 2], revisePagesPerDay: 20 });
    expect(planFromDoc(JSON.parse(JSON.stringify(p)))).toMatchObject({ mode: 'revise', juzs: [1, 2], revisePagesPerDay: 20 });
    expect(validatePlan(base({ juzs: [0] }))).not.toEqual([]);
    expect(validatePlan(base({ surahs: [1, 1] }))).not.toEqual([]);
  });
});
import { scopeChoicePlan, scopeChoiceRanges, pagesInChoice, reviseRoundDays, cleanPlan } from '../src';
describe('goal and scope choices', () => {
  it('maps choices to plan fields and exact ranges', () => {
    expect(scopeChoicePlan({ kind: 'amma', juzs: [], surahs: [] }, 'start')).toMatchObject({ unit: 'ayah', direction: 'backward', mode: 'memorize' });
    const j = scopeChoicePlan({ kind: 'juzs', juzs: [3, 1], surahs: [] }, 'start');
    expect(j).toMatchObject({ unit: 'page', juzs: [1, 3], scope: { fromPage: 1, toPage: 62 } });
    expect(scopeChoicePlan({ kind: 'all', juzs: [], surahs: [] }, 'revise')).toMatchObject({ mode: 'revise', unit: 'page' });
    expect(countAyahRanges(scopeChoiceRanges({ kind: 'surahs', juzs: [], surahs: [112, 113, 114] }))).toBe(4 + 5 + 6);
    expect(countAyahRanges(scopeChoiceRanges({ kind: 'all', juzs: [], surahs: [] }))).toBe(6236);
    expect(pagesInChoice({ kind: 'all', juzs: [], surahs: [] })).toBe(604);
    expect(reviseRoundDays(604, 20, 7)).toBe(31);
    const p = cleanPlan(base({ ...scopeChoicePlan({ kind: 'surahs', juzs: [], surahs: [36] }, 'start') }));
    expect(Object.values(p).includes(undefined as never)).toBe(false); expect(validatePlan(p)).toEqual([]);
  });
});
