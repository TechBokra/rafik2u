import {describe,it,expect} from 'vitest';
import {passagePlaylist,RECITERS} from '../src';
const r=RECITERS[0];
describe('cross-surah passage playlist',()=>{
 it('joins surahs in order with the basmala before the second surah, and repeats',()=>{
  const p=passagePlaylist(r,{surah:67,ayah:29},{surah:68,ayah:2},{repeatEach:1,repeatRange:2});
  const keys=p.map(x=>x.kind==='basmala'?'b':x.surah+':'+x.ayah);
  const once=r.includesBasmala?['67:29','67:30','68:1','68:2']:['67:29','67:30','b','68:1','68:2'];
  expect(keys).toEqual([...once,...once]);
  expect(p.at(-1)!.round).toBe(2);
 });
 it('accepts reversed bounds and single ayahs',()=>{
  expect(passagePlaylist(r,{surah:2,ayah:5},{surah:2,ayah:3}).map(x=>x.ayah)).toEqual([3,4,5]);
  expect(passagePlaylist(r,{surah:112,ayah:2},{surah:112,ayah:2},{repeatEach:3}).length).toBe(3);
 });
});
