import {describe,it,expect} from 'vitest';
import meta from '../../quran-text/data/content-meta.json';
import muk from '../../quran-text/data/tafsir-mukhtasar.json';
import waj from '../../quran-text/data/tafsir-wajiz.json';
import {loadContentMeta,loadTafsir,quarterOfId,quarterStartsIn,surahInfo,tafsirOf,isSajdaId} from '@rafiq/quran-text';
describe('Mushaf reading aids',()=>{
 it('loads surah info, quarters and both tafsirs',()=>{
  loadContentMeta(meta as never);loadTafsir('mukhtasar',muk as never);loadTafsir('wajiz',waj as never);
  expect(surahInfo(1)).toMatchObject({s:1,type:'مكية'});
  expect(quarterOfId(1)).toEqual({hizb:1,quarter:1});
  expect(quarterOfId(8+25)).toEqual({hizb:1,quarter:2});        // 2:26 starts the 2nd quarter
  expect(quarterStartsIn(1,8)).toEqual([{id:1,hizb:1,quarter:1}]);
  expect(quarterOfId(6236)).toEqual({hizb:60,quarter:4});
  expect(tafsirOf('mukhtasar',1).length).toBeGreaterThan(20);
  expect((waj as {ayahs:string[]}).ayahs.filter(Boolean).length).toBe(1510);
  expect(isSajdaId(7+286+200+176+120+165+206)).toBe(true);        // 7:206
 });
});
import data from '../../quran-text/data/quran-hafs.json';
import {loadQuran,juzPages} from '@rafiq/quran-text';
describe('juz pages',()=>{it('juz 1, 2, 30',()=>{loadQuran(data as never);expect(juzPages(1)).toEqual({fromPage:1,toPage:21});expect(juzPages(2).fromPage).toBe(22);expect(juzPages(30)).toEqual({fromPage:582,toPage:604});});});
