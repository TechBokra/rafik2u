import {describe,it,expect,beforeAll} from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import muta from '../../quran-text/sources/qul-mutashabihat.json';
import sim from '../../quran-text/sources/qul-similar-ayah.json';
import {getAyah,loadQuran} from '@rafiq/quran-text';
import {indexMutashabihat,mutashabihatIn,similarAyahsIn,wordsAt,type MutashabihEntry,type SimilarAyahData} from '../src';
beforeAll(()=>loadQuran(data as never));
const read=(s:number,a:number)=>getAyah(s,a).text;
const strip=(t:string)=>t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'').replace(/[ٱأإآ]/g,'ا');
describe('mutashabihat and similar ayahs (QUL)',()=>{
 const idx=indexMutashabihat(muta as unknown as MutashabihEntry[]);
 it('every phrase position fits our ayah text, except a handful where Tanzil splits words differently',()=>{
  let bad=0,total=0;
  for(const e of muta as unknown as MutashabihEntry[])for(const [k,ps] of Object.entries(e.ayahs)){const [s,a]=k.split(':').map(Number);for(const p of ps){total++;if(!wordsAt(read(s,a),s,a,p))bad++;}}
  expect(total).toBeGreaterThan(3000);
  expect(bad).toBeLessThan(10);
 });
 it('2:23 shares «مِّن دُونِ ٱللَّهِ» with other surahs; passages exclude themselves',()=>{
  const n=mutashabihatIn(idx,read,2,23,23);
  const e=n.find(x=>strip(x.phrase)==='من دون الله');
  expect(e).toBeTruthy();
  expect(e!.elsewhere.some(x=>x.surah===19&&x.ayah===48)).toBe(true);
  expect(e!.elsewhere.some(x=>x.surah===2&&x.ayah===23)).toBe(false);
 });
 it('similar ayahs are ranked and outside the passage',()=>{
  const r=similarAyahsIn(sim as unknown as SimilarAyahData,1,1,7);
  expect(r.length).toBeGreaterThan(0);
  expect(r.every(x=>x.score>=70&&!(x.like.surah===1))).toBe(true);
  for(let i=1;i<r.length;i++)expect(r[i-1].score).toBeGreaterThanOrEqual(r[i].score);
 });
});
