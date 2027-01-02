import { describe, expect, it } from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import { TAJWEED_LESSONS, isLearnerVisible, learnerVisibleLessons, lettersOnly, ayahIdOf } from '../src';

const ayahs = (data as unknown as { ayahs: string[] }).ayahs;
const text = (s: number, a: number) => ayahs[ayahIdOf(s, a) - 1];

describe('Tajweed module governance', () => {
  it('no lesson is visible to learners until a named, qualified reviewer approves it', () => {
    expect(learnerVisibleLessons()).toEqual([]);
    expect(TAJWEED_LESSONS.every(l => l.review.status !== 'approved')).toBe(true);
    const approvedWithoutReviewer = { ...TAJWEED_LESSONS[0], review: { status: 'approved' as const, reviewer: null, qualification: null, reviewedOn: null } };
    expect(isLearnerVisible(approvedWithoutReviewer)).toBe(false);
    expect(isLearnerVisible({ ...TAJWEED_LESSONS[0], review: { status: 'approved', reviewer: 'اسم المراجع', qualification: 'إجازة برواية حفص', reviewedOn: '2026-12-10' } })).toBe(true);
  });
  it('unique ids and ordered lessons', () => {
    const ids = TAJWEED_LESSONS.flatMap(l => [l.id, ...l.rules.map(r => `${l.id}/${r.id}`)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TAJWEED_LESSONS.map(l => l.order)).toEqual([...TAJWEED_LESSONS.map(l => l.order)].sort((a, b) => a - b));
  });
  it('every example word occurs in the referenced ayah of the canonical text', () => {
    for (const l of TAJWEED_LESSONS) for (const r of l.rules) for (const x of r.examples) {
      const t = lettersOnly(text(x.surah, x.ayah));
      expect(t, `${l.id}/${r.id} ${x.surah}:${x.ayah} «${x.words}» in «${t}»`).toContain(lettersOnly(x.words));
    }
  });
  it('the letters-only helper never touches the stored text (pure)', () => {
    const before = text(1, 7);
    lettersOnly(before);
    expect(text(1, 7)).toBe(before);
  });
});
