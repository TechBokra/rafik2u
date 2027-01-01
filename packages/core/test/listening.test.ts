import {describe,it,expect} from 'vitest';
import {parseMp3QuranReciters,searchReciters,surahFileUrl,isHafs} from '../src';
const api={reciters:[
 {id:2,name:'عبد الباسط عبد الصمد',moshaf:[{id:1,name:'حفص عن عاصم - مرتل',server:'https://server7.mp3quran.net/basit',surah_list:'1,2,114'},{id:9,name:'ورش عن نافع',server:'http://x.example/',surah_list:'1'}]},
 {id:3,name:'محمد صديق المنشاوي',moshaf:[{id:5,name:'حفص عن عاصم - مجود',server:'https://server10.mp3quran.net/minsh/Almusshaf-Al-Mojawwad/',surah_list:'1,200,x,3'}]},
 {id:4,name:'بلا مصحف',moshaf:[]},{name:'خطأ'}]};
describe('listening catalogue (MP3Quran)',()=>{
 const l=parseMp3QuranReciters(api);
 it('keeps valid https recitations and surahs only',()=>{
  expect(l.map(r=>r.id)).toEqual([2,3]);
  expect(l[0].moshaf).toHaveLength(1);
  expect(l[1].moshaf[0].surahs).toEqual([1,3]);
  expect(()=>parseMp3QuranReciters({})).toThrow();
 });
 it('searches by name ignoring hamza forms and word order',()=>{
  expect(searchReciters(l,'المنشاوى').map(r=>r.id)).toEqual([3]);
  expect(searchReciters(l,'الصمد عبد').map(r=>r.id)).toEqual([2]);
  expect(searchReciters(l,'')).toHaveLength(2);
 });
 it('builds whole-surah URLs',()=>{
  expect(surahFileUrl(l[0].moshaf[0],2)).toBe('https://server7.mp3quran.net/basit/002.mp3');
  expect(()=>surahFileUrl(l[0].moshaf[0],3)).toThrow();
  expect(isHafs(l[0].moshaf[0])).toBe(true);
 });
});
