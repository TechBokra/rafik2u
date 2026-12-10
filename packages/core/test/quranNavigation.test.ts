import { beforeAll, describe, expect, it } from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import {
  loadQuran, getAyah, getPage, pageOfAyahId, ayahId, refFromId, juzOfAyahId, getSurah,
  firstPageOfSurah, lastPageOfSurah, pageLabel, TOTAL_PAGES, type QuranData,
} from '@rafiq/quran-text';
import { compareAyahWithCharacterDiff } from '../src';

beforeAll(() => loadQuran(data as unknown as QuranData));

describe('verified Quran navigation (Hafs, Madani 604 pages)', () => {
  it('maps well-known ayahs to mushaf pages and juz', () => {
    expect(pageOfAyahId(ayahId(1, 1))).toBe(1);
    expect(pageOfAyahId(ayahId(2, 1))).toBe(2);
    expect(pageOfAyahId(ayahId(2, 255))).toBe(42);
    expect(pageOfAyahId(ayahId(18, 1))).toBe(293);
    expect(pageOfAyahId(ayahId(36, 1))).toBe(440);
    expect(pageOfAyahId(ayahId(67, 1))).toBe(562);
    expect(pageOfAyahId(ayahId(114, 6))).toBe(604);
    expect(juzOfAyahId(ayahId(2, 142))).toBe(2);
    expect(juzOfAyahId(ayahId(78, 1))).toBe(30);
  });
  it('pages partition the whole Quran with no gaps or overlaps', () => {
    let count = 0, last = 0;
    for (let p = 1; p <= TOTAL_PAGES; p++) for (const a of getPage(p)) { expect(a.id).toBe(last + 1); last = a.id; count++; }
    expect(count).toBe(6236);
  });
  it('ids round-trip and surahs have the canonical ayah counts', () => {
    for (const id of [1, 7, 8, 293, 6236]) expect(ayahId(refFromId(id).surah, refFromId(id).ayah)).toBe(id);
    expect(getSurah(2).ayahs).toBe(286);
    expect(getSurah(26).ayahs).toBe(227);
    expect(getSurah(108).ayahs).toBe(3);
    expect(firstPageOfSurah(67)).toBe(562);
    expect(lastPageOfSurah(67)).toBe(564);
  });
  it('labels pages and rejects invalid references', () => {
    expect(pageLabel(1)).toContain('1–7');
    expect(() => getPage(0)).toThrow();
    expect(() => getAyah(1, 8)).toThrow();
    expect(() => getAyah(115, 1)).toThrow();
  });
  it('the text-comparison engine accepts standard spelling against this KFGQPC text', () => {
    const r = compareAyahWithCharacterDiff('تبارك الذي بيده الملك وهو على كل شيء قدير', getAyah(67, 1).text);
    expect(r.isMemorizationCorrect).toBe(true);
    const ikhlas = compareAyahWithCharacterDiff('قل هو الله أحد', getAyah(112, 1).text);
    expect(ikhlas.isMemorizationCorrect).toBe(true);
  });
});
