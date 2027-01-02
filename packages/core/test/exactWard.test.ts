import { describe, expect, it } from 'vitest';
import { ayahRangeFromPage, ayahRangeFromSurah, encodeMemorizedInventory, exactCoverage, exactNewAyahs,
  exactNewPages, exactScopeProgress, exactReviewWard, defaultPlan, memorizePage, countAyahRanges, TOTAL_AYAH_IDS } from '../src';
const D = '2026-12-12';
const range = (from:number,to:number) => ayahRangeFromSurah({surah:2,from,to});
const seg = (from:number,to:number) => ({surah:2,from,to});
describe('exact daily ward primitives', () => {
  it('preserves gaps and excludes every covered ayah from new memorization', () => {
    const covered = exactCoverage({memorizedInventory:encodeMemorizedInventory([range(1,5),range(17,24)]),progress:{},surahs:{}}).all;
    expect(exactNewAyahs([range(1,30)],covered,20,'forward')).toEqual([seg(6,16),seg(25,30)]);
    expect(exactScopeProgress([range(1,30)],covered)).toEqual({total:30,done:13,remaining:17});
  });
  it('combines legacy prefix and page coverage without counting duplicates', () => {
    const page = 2, p = memorizePage(defaultPlan(D),page,D);
    const c = exactCoverage({memorizedInventory:encodeMemorizedInventory([range(1,8)]),progress:{[page]:p},
      surahs:{2:{surah:2,done:6,startedOn:D,updatedOn:D,todayStart:0,completedOn:null}}});
    expect(c.declaredOnly).toEqual([range(7,8)]);
    expect(countAyahRanges(c.all)).toBe(8);
  });
  it('reverses surah order but not ayahs within a surah; limits across gaps', () => {
    const a=ayahRangeFromSurah({surah:1,from:1,to:7});
    expect(exactNewAyahs([a,range(1,20)],[range(1,5),range(8,12)],4,'backward')).toEqual([seg(6,7),seg(13,14)]);
  });
  it('assigns just the uncovered fraction of a partially memorized page and skips full pages', () => {
    const p2=ayahRangeFromPage(2), p3=ayahRangeFromPage(3);
    const result=exactNewPages([1,2,2,3],[ayahRangeFromPage(1),{fromId:p2.fromId,toId:p2.fromId+1}],1);
    expect(result).toEqual([{page:2,segments:[seg(3,5)]}]);
    expect(exactNewPages([2,3],[p2,p3],2)).toEqual([]);
  });
  it('never assigns new ayahs to someone declaring the full Quran', () => {
    const full=[{fromId:1,toId:TOTAL_AYAH_IDS}];
    expect(exactNewAyahs(full,full,20,'forward')).toEqual([]);
    expect(exactNewPages([1,604],full,2)).toEqual([]);
  });
  it('reviews only declared gaps and honors today cap and retry evidence', () => {
    const pool=[range(1,5),range(17,24)];
    expect(exactReviewWard(pool,[],D,8)).toEqual([seg(1,5),seg(17,19)]);
    const evidence=[{range:range(1,5),date:D,rating:'good' as const}];
    expect(exactReviewWard(pool,evidence,D,8)).toEqual([seg(17,19)]);
    const all=[...evidence,{range:range(17,19),date:D,rating:'forgot' as const}];
    expect(exactReviewWard(pool,all,D,8)).toEqual([]);
    expect(exactReviewWard(pool,all,'2026-12-13',8)).toEqual([seg(17,24)]);
  });
  it('ignores evidence outside coverage and schedules hard/forgot earlier than good', () => {
    const pool=[range(1,10)];
    const evidence=[{range:range(1,3),date:'2026-12-11',rating:'good' as const},
      {range:range(4,6),date:'2026-12-11',rating:'forgot' as const},
      {range:range(7,9),date:'2026-12-11',rating:'hard' as const},
      {range:range(17,24),date:D,rating:'good' as const}];
    expect(exactReviewWard(pool,evidence,D,10)).toEqual([seg(4,6),seg(10,10)]);
    expect(exactReviewWard(pool,evidence,'2026-12-14',10)).toEqual([seg(4,10)]);
  });
  it('rejects impossible date or caps instead of silently assigning invalid work', () => {
    expect(()=>exactReviewWard([range(1,5)],[],'2026-02-30',5)).toThrow();
    expect(()=>exactNewAyahs([range(1,5)],[],-1,'forward')).toThrow();
    expect(()=>exactReviewWard([range(1,5)],[{range:range(1,5),date:'2026-12-13',rating:'good'}],D,5)).toThrow();
  });
});
