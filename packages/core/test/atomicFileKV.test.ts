import { describe, expect, it } from 'vitest';
import { atomicFileKV, StorageCorruptError, type FileOps } from '../src/atomicFileKV';

class Crash extends Error {}

/** In-memory files. `crashAt` makes the n-th mutating operation fail as if the process died there; `tornAt` writes half the value. */
function memFs(files = new Map<string, string>(), opts: { crashAt?: number; tornAt?: number } = {}) {
  let ops = 0;
  const step = () => { ops++; if (opts.crashAt === ops) throw new Crash(`crash at op ${ops}`); };
  const fs: FileOps = {
    exists: n => files.has(n),
    read: async n => { const v = files.get(n); if (v === undefined) throw new Error('ENOENT'); return v; },
    write: async (n, v) => { ops++; if (opts.tornAt === ops) { files.set(n, v.slice(0, Math.floor(v.length / 2))); throw new Crash('torn'); } if (opts.crashAt === ops) throw new Crash('crash'); files.set(n, v); },
    move: async (a, b) => { step(); if (files.has(b)) throw new Error('EEXIST'); const v = files.get(a); if (v === undefined) throw new Error('ENOENT'); files.delete(a); files.set(b, v); },
    remove: n => { step(); files.delete(n); },
  };
  return { fs, files, ops: () => ops };
}

const OLD = JSON.stringify({ v: 1, progress: { surah: 114, done: 3 } });
const NEW = JSON.stringify({ v: 1, progress: { surah: 114, done: 5 } });

describe('atomic file KV — normal use', () => {
  it('round-trips and leaves only the main file', async () => {
    const m = memFs(); const kv = atomicFileKV(m.fs);
    expect(await kv.get('rafiq.guest.v1')).toBeNull();
    await kv.set('rafiq.guest.v1', OLD); await kv.set('rafiq.guest.v1', NEW);
    expect(await kv.get('rafiq.guest.v1')).toBe(NEW);
    expect([...m.files.keys()]).toEqual(['rafiq.guest.v1.json']);
  });
  it('reads data written by the previous implementation (same file name) unchanged', async () => {
    const m = memFs(new Map([['rafiq.guest.v1.json', OLD], ['rafiq.guest.v1.tmp', '{"half']]));
    expect(await atomicFileKV(m.fs).get('rafiq.guest.v1')).toBe(OLD);
  });
  it('remove clears main, backup and temp', async () => {
    const m = memFs(new Map([['k.json', OLD], ['k.bak', OLD], ['k.tmp', NEW]]));
    await atomicFileKV(m.fs).remove('k'); expect(m.files.size).toBe(0);
  });
});

describe('atomic file KV — interrupted writes (every crash point)', () => {
  // Count the operations of one overwrite so every point is exercised.
  const total = (() => { const m = memFs(new Map([['k.json', OLD]])); return atomicFileKV(m.fs).set('k', NEW).then(() => m.ops()); })();

  it('after a crash at any step, a restart reads the old or the new value — never nothing, never a torn value', async () => {
    const n = await total; expect(n).toBeGreaterThanOrEqual(3);
    for (let crashAt = 1; crashAt <= n; crashAt++) {
      const files = new Map([['k.json', OLD]]);
      const crashed = memFs(files, { crashAt });
      let acked = false;
      try { await atomicFileKV(crashed.fs).set('k', NEW); acked = true; } catch (e) { expect(e).toBeInstanceOf(Crash); }
      const v = await atomicFileKV(memFs(files).fs).get('k');   // app restarted
      expect([OLD, NEW]).toContain(v);
      if (acked) expect(v).toBe(NEW);                             // an acknowledged write is never lost
    }
  });
  it('the old implementation\'s failure window (main deleted, temp not yet moved) is recovered', async () => {
    const files = new Map([['k.tmp', NEW]]);                      // exactly what the old code left behind
    expect(await atomicFileKV(memFs(files).fs).get('k')).toBe(NEW);
    expect(files.has('k.json')).toBe(true);
  });
  it('a torn temp file never replaces good data', async () => {
    const files = new Map([['k.json', OLD]]);
    await expect(atomicFileKV(memFs(files, { tornAt: 1 }).fs).set('k', NEW)).rejects.toBeInstanceOf(Crash);
    expect(await atomicFileKV(memFs(files).fs).get('k')).toBe(OLD);
  });
  it('main moved to backup but not replaced: the backup is restored', async () => {
    const files = new Map([['k.bak', OLD], ['k.tmp', '{"tor']]);
    expect(await atomicFileKV(memFs(files).fs).get('k')).toBe(OLD);
  });
  it('a write after an interrupted write completes cleanly', async () => {
    const files = new Map([['k.bak', OLD], ['k.tmp', NEW]]);
    const kv = atomicFileKV(memFs(files).fs);
    await kv.set('k', JSON.stringify({ v: 2 }));
    expect(await kv.get('k')).toBe('{"v":2}'); expect([...files.keys()]).toEqual(['k.json']);
  });
});

describe('atomic file KV — unreadable data is reported, not hidden', () => {
  it('a corrupt main file with a valid backup returns the backup', async () => {
    const files = new Map([['k.json', '{"broken'], ['k.bak', OLD]]);
    expect(await atomicFileKV(memFs(files).fs).get('k')).toBe(OLD);
  });
  it('nothing recoverable throws StorageCorruptError instead of returning null (so no empty overwrite)', async () => {
    const files = new Map([['k.json', '{"broken']]);
    await expect(atomicFileKV(memFs(files).fs).get('k')).rejects.toBeInstanceOf(StorageCorruptError);
    expect(files.get('k.json')).toBe('{"broken');                // left in place for support
  });
});
