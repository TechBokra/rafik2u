import {describe,it,expect} from 'vitest';
import {maskAyahWords} from '../src';
const ayah='قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ ۚ مَلِكِ ٱلنَّاسِ إِلَٰهِ ٱلنَّاسِ';
describe('gradual hiding',()=>{
 it('keeps the canonical words in order and never hides marks',()=>{
  for(let l=0;l<=4;l++){const m=maskAyahWords(ayah,l);expect(m.map(w=>w.text).join(' ')).toBe(ayah);expect(m.find(w=>w.text==='ۚ')!.hidden).toBe(false);}
 });
 it('hides more at each level, from the end, keeping the first word until the last level',()=>{
  const counts=[0,1,2,3,4].map(l=>maskAyahWords(ayah,l).filter(w=>w.hidden).length);
  expect(counts).toEqual([0,2,4,7,8]);
  for(let l=0;l<4;l++){const a=maskAyahWords(ayah,l),b=maskAyahWords(ayah,l+1);a.forEach((w,i)=>{if(w.hidden)expect(b[i].hidden).toBe(true);});}
  expect(maskAyahWords(ayah,3)[0].hidden).toBe(false);
  expect(maskAyahWords(ayah,9).every(w=>w.hidden||w.text==='ۚ')).toBe(true);
 });
});
