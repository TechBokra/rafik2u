import { describe, expect, it } from 'vitest';
import {
  RECITERS, DEFAULT_RECITER_ID, reciterById, ayahUrl, buildPlaylist, surahPlaylist, attributionAr,
  queueReducer, initialQueue, currentItem, MAX_AUTO_RETRIES, SURAH_AYAH_COUNTS,
} from '../src';

const r = reciterById(DEFAULT_RECITER_ID);

describe('reciter catalogue', () => {
  it('Egyptian reciters first, unique ids, https folders, default is a memorization edition', () => {
    expect(new Set(RECITERS.map(x => x.id)).size).toBe(RECITERS.length);
    const firstNonEg = RECITERS.findIndex(x => x.country !== 'EG');
    expect(RECITERS.slice(0, firstNonEg).every(x => x.country === 'EG')).toBe(true);
    expect(RECITERS.slice(firstNonEg).every(x => x.country !== 'EG')).toBe(true);
    expect(RECITERS.every(x => /^https:\/\/[^ ]+\/$/.test(x.base))).toBe(true);
    expect(r.forMemorization).toBe(true);
    expect(reciterById('nope').id).toBe(RECITERS[0].id);
    expect(attributionAr(r)).toContain('EveryAyah.com');
  });
  it('URLs are SSSAAA.mp3 and reject out-of-range ayahs', () => {
    expect(ayahUrl(r, 2, 255)).toBe(`${r.base}002255.mp3`);
    expect(ayahUrl(r, 114, 6)).toBe(`${r.base}114006.mp3`);
    expect(() => ayahUrl(r, 114, 7)).toThrow();
    expect(() => ayahUrl(r, 0, 1)).toThrow();
  });
});

describe('playlist', () => {
  it('basmala before ayah 1 except Al-Fatiha and At-Tawbah; not when starting mid-surah', () => {
    expect(buildPlaylist(r, { surah: 114, from: 1, to: 2 }).map(x => `${x.kind}:${x.surah}:${x.ayah}`)).toEqual(['basmala:1:1', 'ayah:114:1', 'ayah:114:2']);
    expect(buildPlaylist(r, { surah: 1, from: 1, to: 2 })[0]).toMatchObject({ kind: 'ayah', surah: 1, ayah: 1 });
    expect(buildPlaylist(r, { surah: 9, from: 1, to: 1 })[0]).toMatchObject({ kind: 'ayah', surah: 9 });
    expect(buildPlaylist(r, { surah: 114, from: 3, to: 4 })[0]).toMatchObject({ kind: 'ayah', ayah: 3 });
    expect(buildPlaylist(r, { surah: 114, from: 1, to: 2, basmala: false })[0].kind).toBe('ayah');
  });
  it('repeat each ayah and repeat the range; clamps to 1–20 and to the surah', () => {
    const p = buildPlaylist(r, { surah: 108, from: 1, to: 3, repeatEach: 3, repeatRange: 2, basmala: false });
    expect(p).toHaveLength(18);
    expect(p.slice(0, 4).map(x => [x.ayah, x.rep, x.round])).toEqual([[1, 1, 1], [1, 2, 1], [1, 3, 1], [2, 1, 1]]);
    expect(p[9]).toMatchObject({ ayah: 1, round: 2 });
    expect(buildPlaylist(r, { surah: 108, from: 1, to: 99, repeatEach: 999, basmala: false })).toHaveLength(60);
    expect(surahPlaylist(r, 112).filter(x => x.kind === 'ayah')).toHaveLength(SURAH_AYAH_COUNTS[111]);
  });
});

describe('queue state machine', () => {
  const items = buildPlaylist(r, { surah: 112, from: 1, to: 2, basmala: false });
  it('plays through and ends; finished is ignored unless playing', () => {
    let s = queueReducer(initialQueue(), { type: 'load', items });
    expect(s.status).toBe('loading');
    s = queueReducer(s, { type: 'finished' }); expect(s.index).toBe(0); // not playing yet
    s = queueReducer(s, { type: 'started' }); expect(s.status).toBe('playing');
    s = queueReducer(s, { type: 'finished' }); expect([s.index, s.status]).toEqual([1, 'loading']);
    s = queueReducer(queueReducer(s, { type: 'started' }), { type: 'finished' }); expect(s.status).toBe('ended');
    s = queueReducer(s, { type: 'play' }); expect([s.index, s.status]).toEqual([0, 'loading']);
  });
  it('one silent retry, then a visible error; never skips an ayah', () => {
    let s = queueReducer(initialQueue(), { type: 'load', items });
    s = queueReducer(s, { type: 'failed', message: 'net' });
    expect([s.status, s.retries, s.index]).toEqual(['loading', MAX_AUTO_RETRIES, 0]);
    s = queueReducer(s, { type: 'failed', message: 'net' });
    expect([s.status, s.error, s.index]).toEqual(['error', 'net', 0]);
    s = queueReducer(s, { type: 'retry' });
    expect([s.status, s.retries, s.error]).toEqual(['loading', 0, null]);
  });
  it('interruptions pause; jump and stop', () => {
    let s = queueReducer(queueReducer(queueReducer(initialQueue(), { type: 'load', items }), { type: 'started' }), { type: 'interrupted' });
    expect(s.status).toBe('paused');
    s = queueReducer(s, { type: 'jump', index: 1 }); expect(currentItem(s)?.ayah).toBe(2);
    s = queueReducer(s, { type: 'jump', index: 9 }); expect(s.index).toBe(1);
    s = queueReducer(s, { type: 'stop' }); expect([s.status, s.index]).toEqual(['idle', 0]);
  });
});

describe('platform playback occurrence isolation', () => {
  it('ignores old callbacks after changing range, same-file repetitions and retry', () => {
    const items = buildPlaylist(r, { surah: 114, from: 1, to: 2, repeatEach: 2 });
    let s = queueReducer(initialQueue(), { type: 'load', items });
    const first = s.generation;
    s = queueReducer(s, { type: 'started', generation: first });
    s = queueReducer(s, { type: 'finished', generation: first });
    expect(currentItem(s)).toMatchObject({ kind: 'ayah', ayah: 1, rep: 1 });
    expect(queueReducer(s, { type: 'started', generation: first })).toBe(s);
    const second = s.generation;
    s = queueReducer(s, { type: 'started', generation: second });
    expect(queueReducer(s, { type: 'finished', generation: first })).toBe(s);
    s = queueReducer(s, { type: 'finished', generation: second });
    expect(currentItem(s)).toMatchObject({ ayah: 1, rep: 2 });
    const third = s.generation;
    s = queueReducer(s, { type: 'failed', message: 'network', generation: third });
    expect(queueReducer(s, { type: 'failed', message: 'late', generation: third })).toBe(s);
    const retry = s.generation;
    s = queueReducer(s, { type: 'started', generation: retry });
    s = queueReducer(s, { type: 'failed', message: 'network', generation: retry });
    expect(s.status).toBe('error');
    s = queueReducer(s, { type: 'load', items: buildPlaylist(r, { surah: 113, from: 1, to: 2 }) });
    expect(queueReducer(s, { type: 'finished', generation: retry })).toBe(s);
  });
  it('ignores a late start after pause or stop', () => {
    let s = queueReducer(initialQueue(), { type: 'load', items: buildPlaylist(r, { surah: 114, from: 1, to: 1 }) });
    const gen = s.generation;
    s = queueReducer(s, { type: 'pause' });
    expect(queueReducer(s, { type: 'started', generation: gen })).toBe(s);
    s = queueReducer(s, { type: 'stop' });
    expect(queueReducer(s, { type: 'failed', generation: gen, message: 'late' })).toBe(s);
  });
});
