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

describe('inventory helper: pages covered by surahs', () => {
  it('Juz Amma surahs (78–114) cover pages 582–604 fully', async () => {
    const { pagesCoveredBySurahs } = await import('@rafiq/quran-text');
    const r = pagesCoveredBySurahs(Array.from({ length: 37 }, (_, i) => 78 + i));
    expect(r.full[0]).toBe(582);
    expect(r.full[r.full.length - 1]).toBe(604);
    expect(r.full.length).toBe(23);
    expect(r.partial).toEqual([]);
  });
  it('a surah sharing its page is reported as partial, not silently included', async () => {
    const { pagesCoveredBySurahs } = await import('@rafiq/quran-text');
    const r = pagesCoveredBySurahs([112]);   // al-Ikhlas shares page 604 with al-Falaq and an-Nas
    expect(r.full).toEqual([]);
    expect(r.partial).toEqual([604]);
  });
});

describe('KFGQPC open tanween (U+0656/0657/065E) — engine and display, on KFGQPC-encoded samples', () => {
  // Since 0.7 the bundled text is Tanzil (no open-tanween code points). These literals keep the engine and the
  // display mapping covered for KFGQPC-encoded input (e.g. text pasted from other sources).
  const TAIL_2_20 = "إِنَّ ٱللَّهَ عَلَىٰ كُلِّ شَيۡءٖ قَدِيرٞ";
  const AYAH_2_7 = "خَتَمَ ٱللَّهُ عَلَىٰ قُلُوبِهِمۡ وَعَلَىٰ سَمۡعِهِمۡۖ وَعَلَىٰٓ أَبۡصَٰرِهِمۡ غِشَٰوَةٞۖ وَلَهُمۡ عَذَابٌ عَظِيمٞ";
  it('the comparison engine treats them like tanween: standard spelling is accepted', () => {
    expect(TAIL_2_20.includes('\u0656') && TAIL_2_20.includes('ٞ')).toBe(true);
    expect(compareAyahWithCharacterDiff('إن الله على كل شيء قدير', TAIL_2_20).isMemorizationCorrect).toBe(true);
    expect(compareAyahWithCharacterDiff('ختم الله على قلوبهم وعلى سمعهم وعلى أبصارهم غشاوة ولهم عذاب عظيم', AYAH_2_7).isMemorizationCorrect).toBe(true);
  });
  it('display mapping changes only those three code points', async () => {
    const { toDisplayText } = await import('@rafiq/quran-text');
    const d = toDisplayText(AYAH_2_7);
    expect(d.length).toBe(AYAH_2_7.length);
    expect(d).toContain('ࣱ');
    expect(d.replace(/[ࣰ-ࣲ]/g, '')).toBe(AYAH_2_7.replace(/[ٖٗٞ]/g, ''));
  });
  it('the bundled Tanzil text is accepted with standard spelling too', () => {
    expect(compareAyahWithCharacterDiff('ختم الله على قلوبهم وعلى سمعهم وعلى أبصارهم غشاوة ولهم عذاب عظيم', getAyah(2, 7).text).isMemorizationCorrect).toBe(true);
    expect(compareAyahWithCharacterDiff("\u0625\u0646 \u0627\u0644\u0644\u0647 \u0639\u0644\u0649 \u0643\u0644 \u0634\u064a\u0621 \u0642\u062f\u064a\u0631", getAyah(2, 20).text.split(' ').slice(-6).join(' ')).isMemorizationCorrect).toBe(true);
  });
});
