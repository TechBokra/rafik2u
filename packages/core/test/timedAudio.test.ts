import {describe,it,expect} from 'vitest';
import {buildPlaylist,reciterById,parseTiming,clipSpan,surahTiming} from '../src';
describe('MP3Quran timed playback',()=>{
 it('builds clips of one surah file, with the basmala as ayah 0',()=>{
  const p=buildPlaylist(reciterById('mq-minshawi-murattal'),{surah:112,from:1,to:2,repeatEach:2});
  expect(p.every(x=>x.url==='https://cdn.mp3quran.net/audio/muhammad-minshawi/r1/112.mp3')).toBe(true);
  expect(p.map(x=>x.clip!.ayah)).toEqual([0,1,1,2,2]);
  expect(p[0].kind).toBe('basmala');
 });
 it('parses the API format and extends each span to the next start',async()=>{
  const sample=[{ayah:0,start_time:0,end_time:4670},{ayah:1,start_time:4860,end_time:8040},{ayah:2,start_time:8190,end_time:10760},{ayah:3,start_time:10840,end_time:14180},{ayah:4,start_time:14260,end_time:18870}];
  expect(parseTiming(sample).get(4)).toEqual({startMs:14260,endMs:18870});
  const f=async()=>({ok:true,json:async()=>sample});
  expect(await clipSpan({read:999,surah:112,ayah:1},f)).toEqual({startMs:4860,endMs:8190});
  expect(await clipSpan({read:999,surah:112,ayah:4},f)).toEqual({startMs:14260,endMs:18870});
 });
 it('a failed timing fetch is not cached',async()=>{
  let n=0;const bad=async()=>{n++;return {ok:false,json:async()=>null};};
  await expect(surahTiming(998,1,bad)).rejects.toThrow();
  await new Promise(r=>setTimeout(r,0));
  await expect(surahTiming(998,1,bad)).rejects.toThrow();
  expect(n).toBe(2);
  expect(()=>parseTiming({})).toThrow();
 });
});
