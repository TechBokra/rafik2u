import { beforeAll, describe, expect, it } from 'vitest';
import data from '../../quran-text/data/quran-hafs.json';
import { getAyah, loadQuran, surahs } from '@rafiq/quran-text';
import { DAILY_INSPIRATION, inspirationFor, inspirationText, SURAH_AYAH_COUNTS, DEVELOPER_MESSAGE_AR, MAHYAY_APP } from '../src';
beforeAll(() => loadQuran(data as never));
describe('daily inspiration (owner, 2 Jan 2027)', () => {
  it('is long, valid and sourced', () => {
    expect(DAILY_INSPIRATION.length).toBeGreaterThanOrEqual(60);
    for (const it of DAILY_INSPIRATION) {
      if (it.kind === 'ayah') { expect(it.ayah).toBeGreaterThanOrEqual(1); expect(it.ayah).toBeLessThanOrEqual(SURAH_AYAH_COUNTS[it.surah - 1]); expect(getAyah(it.surah, it.ayah).text.split(' ').length).toBeLessThanOrEqual(20); }
      if (it.kind === 'hadith') expect(it.source).toMatch(/البخاري|مسلم|الترمذي|أبو داود/);
    }
    const keys = DAILY_INSPIRATION.map(x => JSON.stringify(x)); expect(new Set(keys).size).toBe(keys.length);
  });
  it('changes daily and renders a notification', () => {
    expect(inspirationFor('2027-01-02')).not.toBe(inspirationFor('2027-01-03'));
    const t = inspirationText({ kind: 'ayah', surah: 87, ayah: 6 }, (s, a) => getAyah(s, a).text, s => surahs()[s - 1].name);
    expect(t.body).toMatch(/سورة الأعلى$/);
    expect(DEVELOPER_MESSAGE_AR).toMatch(/Tech Bokra[\s\S]*عمر تامر الشافعي[\s\S]*إبراهيم مصطفى الحلو/);
    expect(MAHYAY_APP.url).toMatch(/id=com\.mahyay\.app$/);
  });
});
