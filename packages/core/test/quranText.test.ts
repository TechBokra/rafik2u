import { describe, expect, it } from 'vitest';
import { compareAyahWithCharacterDiff as compare, isWordMatchingUthmaniWord } from '../src';

/** Word-level helper: status of the single aligned word. */
const status = (typed: string, uthmani: string) => compare(typed, uthmani).alignedWords.map(w => w.status);
const ok = (typed: string, uthmani: string) => compare(typed, uthmani).isMemorizationCorrect;

// Al-Mulk 67:1 in Uthmani script (canonical text, never modified by the engine).
const MULK_1 = 'تَبَٰرَكَ ٱلَّذِى بِيَدِهِ ٱلْمُلْكُ وَهُوَ عَلَىٰ كُلِّ شَىْءٍ قَدِيرٌ';

describe('Uthmani dotless yā\' (ى read as ي) — regression for reported شيء issue', () => {
  it('شَىْءٍ typed in standard spelling is correct', () => {
    expect(status('شيء', 'شَىْءٍ')).toEqual(['correct']);
    expect(status('شَيْءٍ', 'شَىْءٍ')).toEqual(['correct']);
  });
  it('typing the Uthmani dotless form is accepted as an orthographic variant', () => {
    expect(ok('شىء', 'شَىْءٍ')).toBe(true);
  });
  it('word-final ى after kasra is yā\' (ٱلَّذِى, فِى)', () => {
    expect(status('الذي', 'ٱلَّذِى')).toEqual(['correct']);
    expect(status('في', 'فِى')).toEqual(['correct']);
  });
  it('the full ayah 67:1 typed in standard spelling is fully correct', () => {
    const r = compare('تبارك الذي بيده الملك وهو على كل شيء قدير', MULK_1);
    expect(r.isMemorizationCorrect).toBe(true);
    expect(r.errorWordCount).toBe(0);
    expect(r.alignedWords.every(w => w.status === 'correct')).toBe(true);
  });
  it('the same ayah with full standard diacritics is correct', () => {
    expect(ok('تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', MULK_1)).toBe(true);
  });
});

describe('alif maqṣūra stays alif maqṣūra', () => {
  it('ى with dagger alef or after fatḥa/tanwīn is not turned into ي', () => {
    expect(status('على', 'عَلَىٰ')).toEqual(['correct']);
    expect(status('موسى', 'مُوسَىٰ')).toEqual(['correct']);
    expect(status('هدى', 'هُدًى')).toEqual(['correct']);
  });
  it('ي typed for a word-final alif maqṣūra is a tolerated variant, not an exact match', () => {
    expect(status('علي', 'عَلَىٰ')).toEqual(['keyboard_variant']);
    expect(ok('علي', 'عَلَىٰ')).toBe(true);
  });
});

describe('diacritics and hamza seats are not penalized', () => {
  it('ignores missing or extra tashkīl', () => {
    expect(ok('قل هو الله أحد', 'قُلْ هُوَ ٱللَّهُ أَحَدٌ')).toBe(true);
    expect(ok('قُلْ هُوَ اللَّهُ أَحَدٌ', 'قُلْ هُوَ ٱللَّهُ أَحَدٌ')).toBe(true);
  });
  it('accepts alef-hamza and hamza-seat variants', () => {
    expect(ok('قل هو الله احد', 'قُلْ هُوَ ٱللَّهُ أَحَدٌ')).toBe(true);
    expect(ok('شيئ', 'شَىْءٍ')).toBe(true);
  });
});

describe('genuinely different letters and words are still errors', () => {
  it('ص vs س, ض vs ظ, ذ vs ز are errors', () => {
    expect(ok('اهدنا السراط المستقيم', 'ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ')).toBe(false);
    expect(ok('ولا الظالين', 'وَلَا ٱلضَّآلِّينَ')).toBe(false);
    expect(ok('الزي', 'ٱلَّذِى')).toBe(false);
  });
  it('ي vs ى does not mask a real letter change', () => {
    expect(ok('شين', 'شَىْءٍ')).toBe(false);
  });
  it('distinct words are never conflated (عِلْم vs عالم)', () => {
    expect(isWordMatchingUthmaniWord('عالم', 'عِلْمٍ')).toBe(false);
  });
  it('missing words are reported', () => {
    const r = compare('تبارك الذي بيده الملك وهو كل شيء قدير', MULK_1);
    expect(r.isMemorizationCorrect).toBe(false);
    expect(r.alignedWords.some(w => w.status === 'missing_word')).toBe(true);
  });
});

describe('canonical Quran text is preserved', () => {
  it('expected words are returned exactly as given', () => {
    const before = MULK_1;
    const r = compare('تبارك الذي بيده الملك وهو على كل شيء قدير', MULK_1);
    expect(MULK_1).toBe(before);
    expect(r.alignedWords.map(w => w.expectedWordDisplay).join(' ')).toBe(MULK_1);
  });
});
