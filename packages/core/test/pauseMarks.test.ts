import {beforeAll,describe,it,expect} from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import marks from '../../quran-text/data/pause-marks.json';
import {getAyah,loadQuran,loadPauseMarks,withPauseMarks,hasPauseMarks} from '@rafiq/quran-text';
beforeAll(()=>{loadQuran(data as never);});
describe('pause marks (display only)',()=>{
 it('returns the canonical text unchanged until marks are loaded',()=>{
  expect(hasPauseMarks()).toBe(false);
  expect(withPauseMarks(getAyah(2,2))).toBe(getAyah(2,2).text);
 });
 it('inserts Tanzil marks after their words; removing them gives the canonical text back',()=>{
  loadPauseMarks(marks as never);
  const t=withPauseMarks(getAyah(2,2));
  expect(t.split(' ').filter(w=>w==='\u06DB')).toHaveLength(2);           // لَا رَيْبَ ۛ فِيهِ ۛ
  expect(t.split(' ')[4]).toBe('\u06DB');
  let n=0;
  for(let id=1;id<=6236;id++){ const r={...getAyah(1,1),id,text:(data as {ayahs:string[]}).ayahs[id-1]}; const w=withPauseMarks(r);
   const back=w.split(' ').filter(x=>!/^[\u06D6-\u06DC]+$/.test(x)); n+=w.split(' ').length-back.length; expect(back.join(' ')).toBe(r.text); }
  expect(n).toBe(4364);
 });
 it('ayah 1 after a separated basmala keeps marks on the right word',()=>{
  expect(withPauseMarks(getAyah(2,1))).toBe(getAyah(2,1).text);
  const w=withPauseMarks(getAyah(6,1)).split(' '); expect(w[9]).toBe('\u06D6'); expect(w[8]).toBe(getAyah(6,1).text.split(' ')[8]);   // وَٱلنُّورَ ۖ
 });
});
