import {describe,it,expect} from 'vitest';
import {makeQuizQuestion,gradeQuizAnswer,QUIZ_INPUT_LIMIT} from '../src';
const txt=(s:number,a:number)=>s===112&&a===1?'قُلْ هُوَ ٱللَّهُ أَحَدٌ':a===2?'ٱللَّهُ ٱلصَّمَدُ':'قُلْ أَعُوذُ';
describe('learner quizzes',()=>{
 it('confines adjacent questions to declared contiguous segments and one surah',()=>{
  const seg=[{surah:2,from:1,to:5},{surah:2,from:17,to:24},{surah:112,from:1,to:1}];
  for(const mode of ['next','previous'] as const)for(let i=0;i<100;i++){
   const q=makeQuizQuestion(seg,mode,txt,i)!;
   expect(seg.some(r=>r.surah===q.surah&&r.from<=q.ayah&&r.to>=q.ayah&&r.from<=q.promptAyah!&&r.to>=q.promptAyah!)).toBe(true);
  }
  expect(makeQuizQuestion([{surah:112,from:1,to:1}],'next',txt,0)).toBeNull();
 });
 it('keeps the exact canonical answer, avoids immediate repeat where possible and masks one lexical word',()=>{
  const seg=[{surah:112,from:1,to:2}];
  const q=makeQuizQuestion(seg,'missing',txt,0)!;
  expect([q.before,q.expected,q.after].filter(Boolean).join(' ')).toBe(txt(112,1));
  expect(makeQuizQuestion(seg,'missing',txt,0,q.key)!.key).not.toBe(q.key);
  expect(makeQuizQuestion(seg,'written',txt,0)!.expected).toBe(txt(112,1));
  expect(makeQuizQuestion(seg,'missing',()=> 'الم',0)).toBeNull();
 });
 it('uses existing orthographic engine, flags missing/replaced words, rejects oversized and empty inputs',()=>{
  const q=makeQuizQuestion([{surah:112,from:1,to:1}],'written',txt,0)!;
  expect(gradeQuizAnswer(q,'قل هو الله أحد').isMemorizationCorrect).toBe(true);
  expect(gradeQuizAnswer(q,'قل الله أحد').isMemorizationCorrect).toBe(false);
  expect(gradeQuizAnswer(q,'قل هو الله صمد').isMemorizationCorrect).toBe(false);
  for(const bad of ['', '123', 'ا'.repeat(QUIZ_INPUT_LIMIT+1),'ا'.repeat(81)])expect(()=>gradeQuizAnswer(q,bad)).toThrow(RangeError);
 });
});
