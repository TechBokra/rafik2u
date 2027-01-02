import { describe, expect, it } from 'vitest';
import { mushafPlaylist, neighbourAyahIndex, pauseLengthMs, reciterById, DEFAULT_RECITER_ID } from '../src';
const r = reciterById(DEFAULT_RECITER_ID);
describe('listening inside the Mushaf (Mahyay)', () => {
  it('recite continuously across surahs', () => {
    const it = mushafPlaylist(r, { surah: 113, ayah: 4 }, { surah: 114, ayah: 6 }, { teach: false, repeat: 3, pause: true, range: 'continue' });
    expect(it.filter(x => x.kind === 'ayah').map(x => `${x.surah}:${x.ayah}`)).toEqual(['113:4', '113:5', '114:1', '114:2', '114:3', '114:4', '114:5', '114:6']);
    expect(it.some(x => x.pauseAfter)).toBe(false);
  });
  it('teach: each ayah N times with a pause after it', () => {
    const it = mushafPlaylist(r, { surah: 112, ayah: 1 }, { surah: 112, ayah: 2 }, { teach: true, repeat: 3, pause: true, range: 'page' });
    const ay = it.filter(x => x.kind === 'ayah');
    expect(ay).toHaveLength(6); expect(ay.every(x => x.pauseAfter)).toBe(true);
    const i2 = neighbourAyahIndex(it, it.indexOf(ay[0]), 1);
    expect(it[i2]).toMatchObject({ surah: 112, ayah: 2, rep: 1 });
    expect(neighbourAyahIndex(it, it.indexOf(ay[4]), -1)).toBe(it.indexOf(ay[0]));
    expect(neighbourAyahIndex(it, it.length - 1, 1)).toBe(-1);
    expect(pauseLengthMs(100)).toBe(1500); expect(pauseLengthMs(60000)).toBe(20000);
  });
});
