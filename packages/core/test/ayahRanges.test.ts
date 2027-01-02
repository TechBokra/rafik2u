import { describe, expect, it } from 'vitest';
import { 
  ayahRangeFromPage, ayahRangeFromSurah, countAyahRanges, coversAyahRange,
  intersectAyahRanges, normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, unionAyahRanges,
  type AyahIdRange,
} from '../src';
import { TOTAL_AYAH_IDS } from '../src/quranIndex';
const r = (fromId: number, toId: number): AyahIdRange => ({ fromId, toId });
const expanded = (rs: readonly AyahIdRange[]) => [...new Set(rs.flatMap(x => Array.from({ length: x.toId - x.fromId + 1 }, (_, i) => x.fromId + i)))].sort((a,b) => a-b);

describe('canonical Hafs ayah coverage', () => {
  it('preserves gaps, coalesces touching ranges and never mutates input', () => {
    const input = [r(17,24), r(1,5), r(4,6), r(17,24), r(7,7)];
    const saved = JSON.stringify(input);
    expect(normalizeAyahRanges(input)).toEqual([r(1,7),r(17,24)]);
    expect(countAyahRanges(input)).toBe(15);
    expect(JSON.stringify(input)).toBe(saved);
    expect(normalizeAyahRanges(normalizeAyahRanges(input))).toEqual(normalizeAyahRanges(input));
  });
  it('operates on empty, disjoint, overlapping and fully covered sets', () => {
    expect(unionAyahRanges([],[])).toEqual([]);
    expect(unionAyahRanges([r(1,5)], [r(4,8),r(17,24)])).toEqual([r(1,8),r(17,24)]);
    expect(subtractAyahRanges([r(1,10)], [r(3,7)])).toEqual([r(1,2),r(8,10)]);
    expect(subtractAyahRanges([r(1,3),r(7,9)], [r(2,8)])).toEqual([r(1,1),r(9,9)]);
    expect(subtractAyahRanges([r(1,4)], [r(1,4)])).toEqual([]);
    expect(intersectAyahRanges([r(1,5),r(17,24)], [r(4,20)])).toEqual([r(4,5),r(17,20)]);
    expect(coversAyahRange([r(1,5),r(7,10)], r(4,8))).toBe(false);
    expect(coversAyahRange([r(1,5),r(6,10)], r(4,8))).toBe(true);
  });
  it('rejects invalid bounds, reversed ranges, fractions and sparse lists', () => {
    for (const bad of [r(0,1), r(1,6237), r(2,1), r(1.5,2), r(NaN,2), r(1,Infinity)]) {
      expect(() => normalizeAyahRanges([bad])).toThrow(RangeError);
    }
    expect(() => normalizeAyahRanges(Array(1))).toThrow(RangeError);
    expect(() => ayahRangeFromSurah({surah: 1,from: 1,to: 8})).toThrow(RangeError);
    expect(() => ayahRangeFromSurah({surah: 0,from: 1,to: 1})).toThrow(RangeError);
    expect(() => ayahRangeFromPage(605)).toThrow(RangeError);
  });
  it('keeps disjoint ranges in Al-Baqarah and converts back exactly', () => {
    const segments = [{surah: 2,from: 1,to: 5}, {surah: 2,from: 17,to: 24}];
    const ranges = segments.map(ayahRangeFromSurah);
    expect(rangesToSurahSegments(ranges)).toEqual(segments);
    expect(countAyahRanges(ranges)).toBe(13);
  });
  it('uses one range for the entire Quran and splits into 114 surahs only for display', () => {
    const entire = [r(1,TOTAL_AYAH_IDS)];
    const segments = rangesToSurahSegments(entire);
    expect(segments).toHaveLength(114);
    expect(segments[0]).toEqual({surah: 1,from: 1,to: 7});
    expect(segments[113]).toEqual({surah: 114,from: 1,to: 6});
    expect(normalizeAyahRanges(segments.map(ayahRangeFromSurah))).toEqual(entire);
    expect(countAyahRanges(entire)).toBe(6236);
    expect(normalizeAyahRanges(Array.from({length: 604}, (_,i) => ayahRangeFromPage(i+1)))).toEqual(entire);
  });
  it('matches a per-ayah set oracle for deterministic overlapping and disjoint samples', () => {
    let state = 15;
    const next = () => { state = (Math.imul(state,1664525)+1013904223) >>> 0; return state; };
    const sample = () => Array.from({length: next()%10}, () => {
      const start = next()%60+1;
      return r(start,start+next()%12);
    });
    for (let i=0;i<250;i++) {
      const a = sample(), b = sample();
      const sa = expanded(a), sb = expanded(b);
      expect(expanded(unionAyahRanges(a,b))).toEqual([...new Set([...sa,...sb])].sort((x,y)=>x-y));
      expect(expanded(subtractAyahRanges(a,b))).toEqual(sa.filter(x=>!sb.includes(x)));
      expect(expanded(intersectAyahRanges(a,b))).toEqual(sa.filter(x=>sb.includes(x)));
      expect(countAyahRanges(a)).toBe(sa.length);
    }
  });
});
