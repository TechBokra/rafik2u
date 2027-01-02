import {describe,it,expect,beforeAll} from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import {buildExam,updateWeakAyahs,matchSurahName,makeQuizQuestion,summarizeExam,gradeSurahChoice,ayahOpening,reminderSlots,QUIZ_MODES,CLASSIC_QUIZ_MODES} from '../src';
import {getAyah,loadQuran} from '@rafiq/quran-text';
beforeAll(()=>loadQuran(data as never));
const read=(s:number,a:number)=>getAyah(s,a).text;
const seg=[{surah:2,from:1,to:5},{surah:2,from:17,to:24},{surah:67,from:1,to:30},{surah:112,from:1,to:4}];
const inside=(s:number,a:number)=>seg.some(r=>r.surah===s&&r.from<=a&&r.to>=a);
describe('comprehensive exam',()=>{
 it('has the requested length, covers every type, stays inside declared segments and never repeats an ayah',()=>{
  for(let seed=0;seed<40;seed++){
   const ex=buildExam(seg,read,10,seed);
   expect(ex.length).toBe(10);
   expect(new Set(ex.map(q=>q.mode))).toEqual(new Set(CLASSIC_QUIZ_MODES));
   expect(new Set(ex.map(q=>q.surah+':'+q.ayah)).size).toBe(10);
   for(const q of ex){expect(inside(q.surah,q.ayah)).toBe(true);if(q.promptAyah)expect(inside(q.surah,q.promptAyah)).toBe(true);}
  }
 });
 it('spreads questions across all memorized surahs, and is reproducible per seed',()=>{
  const ex=buildExam(seg,read,20,3);
  expect(new Set(ex.map(q=>q.surah))).toEqual(new Set([2,67,112]));
  expect(buildExam(seg,read,20,3)).toEqual(ex);
  expect(buildExam(seg,read,500,1).length).toBe(47);
  expect(buildExam([],read,10,1)).toEqual([]);
 });
 it('asks by opening words, keeps canonical text, and offers the right surah among four',()=>{
  const ex=buildExam(seg,read,20,5);
  for(const q of ex.filter(q=>q.mode==='written')){expect(q.opening).toBeTruthy();expect(read(q.surah,q.ayah).startsWith(q.opening!)).toBe(true);expect(q.expected).toBe(read(q.surah,q.ayah));}
  for(const q of ex.filter(q=>q.mode==='surah')){expect(q.options!.length).toBe(4);expect(new Set(q.options).size).toBe(4);expect(q.options).toContain(q.surah);expect(gradeSurahChoice(q,q.surah)).toBe(true);expect(gradeSurahChoice(q,q.options!.find(n=>n!==q.surah)!)).toBe(false);}
  expect(ayahOpening('الم')).toBeNull();
  expect(makeQuizQuestion([{surah:2,from:1,to:1}],'surah',read,0)).toBeNull();
 });
 it('summarizes by type and merges wrong ayahs into segments to re-test',()=>{
  const s=summarizeExam([{key:'a',mode:'written',surah:2,ayah:3,correct:false},{key:'b',mode:'next',surah:2,ayah:4,correct:false},{key:'c',mode:'surah',surah:67,ayah:1,correct:true}]);
  expect(s).toMatchObject({total:3,correct:1,weak:[{surah:2,from:3,to:4}]});
  expect(s.byMode.written).toEqual({total:1,correct:0});
 });
});
describe('reminders without a plan',()=>{
 it('schedules every day in free mode, skips today once the time has passed, and nothing when off',()=>{
  const on={enabled:true,hour:20,minute:0};
  expect(reminderSlots(null,on,'2026-12-19',19*60).length).toBe(28);
  expect(reminderSlots(null,on,'2026-12-19',21*60)[0].date).toBe('2026-12-20');
  expect(reminderSlots(null,{...on,enabled:false},'2026-12-19',0)).toEqual([]);
  expect(reminderSlots({startDate:'2026-12-19',studyDays:[6]},on,'2026-12-19',0).every(s=>new Date(s.date+'T12:00:00Z').getUTCDay()===6)).toBe(true);
 });
});
describe('weak ayahs carry into the next exam',()=>{
 it('takes up to half the exam from earlier mistakes, inside declared segments only',()=>{
  const weak=[{surah:67,from:10,to:11},{surah:112,from:3,to:3},{surah:3,from:1,to:5}];
  for(let seed=0;seed<30;seed++){
   const ex=buildExam(seg,read,10,seed,undefined,weak);
   const hits=ex.filter(q=>(q.surah===67&&(q.ayah===10||q.ayah===11))||(q.surah===112&&q.ayah===3));
   expect(hits.length).toBe(3);
   expect(ex.length).toBe(10);
   expect(ex.some(q=>q.surah===3)).toBe(false);
  }
 });
 it('adds wrong answers and removes ayahs answered correctly',()=>{
  const prev=[{surah:2,from:3,to:5}];
  const next=updateWeakAyahs(prev,[{key:'a',mode:'written',surah:2,ayah:4,correct:true},{key:'b',mode:'surah',surah:67,ayah:1,correct:false}]);
  expect(next).toEqual([{surah:2,from:3,to:3},{surah:2,from:5,to:5},{surah:67,from:1,to:1}]);
 });
});
describe('typed surah names',()=>{
 it('accepts common spellings and rejects others',()=>{
  const names=['الفاتحة','البقرة','آل عمران'];
  expect(matchSurahName('البقره',names)).toBe(2);
  expect(matchSurahName('سورة بقرة',names)).toBe(2);
  expect(matchSurahName('ال عمران',names)).toBe(3);
  expect(matchSurahName('الفاتِحَة',names)).toBe(1);
  expect(matchSurahName('٢',names)).toBe(2);
  expect(matchSurahName('النساء',names)).toBeNull();
 });
});
