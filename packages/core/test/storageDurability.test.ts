import { describe, expect, it } from 'vitest';
import { atomicFileKV, createLearnerSession, defaultPlan, GuestDataError, localRepo, memoryKV, newSessionId, StorageCorruptError, type FileOps, type KeyValue } from '../src';

// RAFIQ-14 review §2: guest storage durability.
const D = '2026-12-11';
const tick = () => new Promise(r => setTimeout(r, Math.floor(Math.random() * 3)));

/** Files with random async delays (to expose interleaving) and an optional crash at the n-th mutation. */
function slowFs(files = new Map<string, string>(), crashAt?: number) {
  let ops = 0;
  const mut = () => { ops++; if (crashAt === ops) throw new Error(`crash at ${ops}`); };
  const fs: FileOps = {
    exists: n => files.has(n),
    read: async n => { await tick(); const v = files.get(n); if (v === undefined) throw new Error('ENOENT'); return v; },
    write: async (n, v) => { await tick(); mut(); files.set(n, v); },
    move: async (a, b) => { await tick(); mut(); if (files.has(b)) throw new Error('EEXIST'); const v = files.get(a); if (v === undefined) throw new Error('ENOENT'); files.delete(a); files.set(b, v); },
    remove: n => { mut(); files.delete(n); },
  };
  return { fs, files };
}
/** A KeyValue whose every call yields, so unsynchronized read-modify-write loses updates. */
function slowKV(): KeyValue {
  const m = memoryKV();
  return { get: async k => { await tick(); return m.get(k); }, set: async (k, v) => { await tick(); await m.set(k, v); }, remove: async k => { await tick(); await m.remove(k); } };
}

describe('atomicFileKV: recovery errors are not swallowed', () => {
  it('a write over unreadable data is refused and the data is left untouched', async () => {
    const { fs, files } = slowFs(new Map([['k.json', '{"brok']]));
    await expect(atomicFileKV(fs).set('k', '{"v":1}')).rejects.toBeInstanceOf(StorageCorruptError);
    expect([...files]).toEqual([['k.json', '{"brok']]);
  });
});

describe('atomicFileKV: concurrent operations on one key', () => {
  it('20 parallel writes and reads: no error, no stray temp/backup file, every read is a complete value', async () => {
    const { fs, files } = slowFs(new Map([['k.json', '{"n":-1}']]));
    const kv = atomicFileKV(fs);
    const values = Array.from({ length: 20 }, (_, n) => JSON.stringify({ n }));
    const reads: (string | null)[] = [];
    await Promise.all([...values.map(v => kv.set('k', v)), ...values.map(async () => { reads.push(await kv.get('k')); })]);
    expect([...files.keys()]).toEqual(['k.json']);
    expect(values).toContain(files.get('k.json'));
    for (const r of reads) expect(() => JSON.parse(r!)).not.toThrow();
    expect(await kv.get('k')).toBe(values[values.length - 1]);   // calls run in order
  });
});

describe('atomicFileKV: interrupted removal', () => {
  it('a crash at any step of remove never brings back an older value', async () => {
    // State left by a write that crashed after replacing the main file but before deleting the backup.
    for (let crashAt = 1; crashAt <= 2; crashAt++) {
      const files = new Map([['k.json', '{"v":"new"}'], ['k.bak', '{"v":"old"}']]);
      await atomicFileKV(slowFs(files, crashAt).fs).remove('k').catch(() => undefined);
      expect([null, '{"v":"new"}']).toContain(await atomicFileKV(slowFs(files).fs).get('k'));
    }
  });
});

describe('localRepo: valid JSON with an incompatible guest schema', () => {
  for (const [label, raw] of [
    ['newer version', JSON.stringify({ v: 2, plan: null, progress: {}, surahs: {}, days: [], sessions: [] })],
    ['wrong shape', JSON.stringify({ v: 1, progress: [1, 2, 3], surahs: {} })],
    ['surah records without numbers', JSON.stringify({ v: 1, surahs: { 114: { done: 'five' } } })],
    ['not an object', JSON.stringify([1, 2])],
  ] as const) {
    it(`${label}: load is refused and a save cannot replace it with an empty snapshot`, async () => {
      const kv = memoryKV(); await kv.set('rafiq.guest.v1', raw);
      const repo = localRepo(kv, 'android');
      await expect(repo.load('guest')).rejects.toBeInstanceOf(GuestDataError);
      await expect(repo.savePlan('guest', defaultPlan(D))).rejects.toBeInstanceOf(GuestDataError);
      await expect(repo.hasData()).rejects.toBeInstanceOf(GuestDataError);
      expect(await kv.get('rafiq.guest.v1')).toBe(raw);
    });
  }
  it('the learner session reports a load error instead of showing an empty guest space', async () => {
    const kv = memoryKV(); const raw = JSON.stringify({ v: 2, surahs: { 114: { surah: 114, done: 5 } } });
    await kv.set('rafiq.guest.v1', raw);
    const s = createLearnerSession({ guest: localRepo(kv, 'android'), cloud: null, today: () => D });
    await s.init().catch(() => undefined);
    expect(s.state.loadError).not.toBeNull();
    expect(s.snap).toBeNull();
    expect(await kv.get('rafiq.guest.v1')).toBe(raw);
  });
});

describe('localRepo: concurrent read-modify-write', () => {
  const plan = defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6] });
  it('a session commit and a journal update in parallel both survive', async () => {
    const repo = localRepo(slowKV(), 'android'); await repo.savePlan('guest', plan);
    const snap = await repo.load('guest');
    await Promise.all([
      repo.commitSession('guest', snap, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 3 }] }, newSessionId()),
      repo.setImportState({ to: 'G', phase: 'started', hash: 'h', at: D }),
    ]);
    expect((await repo.load('guest')).surahs[114].done).toBe(3);
    expect(await repo.importState()).toMatchObject({ to: 'G', phase: 'started' });
  });
  it('two repos over the same storage share the queue (no lost update)', async () => {
    const kv = slowKV(); const a = localRepo(kv, 'android'), b = localRepo(kv, 'android');
    await a.savePlan('guest', plan);
    const snap = await a.load('guest');
    await Promise.all([
      a.commitSession('guest', snap, D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 3 }] }, newSessionId()),
      b.markImported('X'),
    ]);
    const s = await a.load('guest');
    expect(s.surahs[114].done).toBe(3);
    expect(s.sessions).toHaveLength(1);
  });
  it('interrupted archive-and-reset (archive written, guest not yet removed) loses nothing and can be retried', async () => {
    const kv = memoryKV(); const repo = localRepo(kv, 'android'); await repo.savePlan('guest', plan);
    const realRemove = kv.remove.bind(kv); let fail = true;
    kv.remove = async k => { if (fail) throw new Error('crash'); return realRemove(k); };
    await expect(repo.archiveAndReset('G')).rejects.toThrow('crash');
    expect(await repo.hasData()).toBe(true);                       // guest still there
    fail = false;
    await repo.archiveAndReset('G');
    expect(await repo.hasData()).toBe(false);
  });
});
