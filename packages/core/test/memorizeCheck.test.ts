import {describe,it,expect} from 'vitest';
import {parseRemainingAyahs,memorizedParts,summarizeExam,exactNewAyahs,ayahRangeFromSurah} from '../src';
const seg={surah:2,from:1,to:10};
describe('end-of-memorization question',()=>{
 it('reads ranges and lists in Arabic or Latin digits',()=>{
  expect(parseRemainingAyahs('٣-٥',seg)).toEqual({ayahs:[3,4,5]});
  expect(parseRemainingAyahs('1، 2، 3',seg)).toEqual({ayahs:[1,2,3]});
  expect(parseRemainingAyahs('٣ و٥ إلى ٧',seg)).toEqual({ayahs:[3,5,6,7]});
  expect(parseRemainingAyahs('1 to 3',seg)).toHaveProperty('error');
  expect(parseRemainingAyahs('11',seg)).toHaveProperty('error');
  expect(parseRemainingAyahs('',seg)).toHaveProperty('error');
 });
 it('keeps only what was memorized',()=>{
  expect(memorizedParts(seg,[3,4,5])).toEqual([{surah:2,from:1,to:2},{surah:2,from:6,to:10}]);
  expect(memorizedParts(seg,[])).toEqual([seg]);
  expect(memorizedParts({surah:2,from:1,to:2},[1,2])).toEqual([]);
 });
 it('next day continues with the ayahs left, then the next surah in the chosen direction',()=>{
  const scope=[114,113,112].map(s=>ayahRangeFromSurah({surah:s,from:1,to:s===114?6:s===113?5:4}));
  const covered=[ayahRangeFromSurah({surah:114,from:1,to:3}),ayahRangeFromSurah({surah:114,from:6,to:6})];
  expect(exactNewAyahs(scope,covered,5,'backward')).toEqual([{surah:114,from:4,to:5},{surah:113,from:1,to:3}]);
 });
});
describe('exam result',()=>{
 it('gives a percentage and the numbers of the wrong questions',()=>{
  const s=summarizeExam([{key:'a',mode:'next',surah:1,ayah:2,correct:true},{key:'b',mode:'next',surah:1,ayah:3,correct:false},{key:'c',mode:'missing',surah:1,ayah:4,correct:true},{key:'d',mode:'surah',surah:1,ayah:5,correct:false}]);
  expect(s.percent).toBe(50); expect(s.wrongQuestions).toEqual([2,4]);
  expect(summarizeExam([]).percent).toBe(0);
 });
});
