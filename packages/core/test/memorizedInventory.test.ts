import { describe, expect, it } from 'vitest';
import { decodeMemorizedInventory, encodeMemorizedInventory, mergeMemorizedInventory, localRepo, memoryKV, guestDataHash, GuestDataError, GUEST_KEY, createLearnerSession, defaultPlan, type CloudRepo } from '../src';

const a = [{ fromId: 8, toId: 12 }], b = [{ fromId: 24, toId: 31 }];
const D = '2026-12-12';
describe('versioned explicit memorized inventory', () => {
  it('preserves disjoint ranges and counts only unique additions', () => {
    const first = mergeMemorizedInventory(undefined, a);
    const next = mergeMemorizedInventory(first.inventory, [...a, ...b]);
    expect(first.added).toBe(5); expect(next.added).toBe(8);
    expect(decodeMemorizedInventory(next.inventory)).toEqual([...a, ...b]);
    expect(mergeMemorizedInventory(next.inventory, a).added).toBe(0);
  });
  it('round-trips full Quran and worst-case fragmented coverage with fixed storage', () => {
    const full = [{ fromId: 1, toId: 6236 }];
    const fragmented = Array.from({ length: 3118 }, (_, i) => ({ fromId: 2 * i + 1, toId: 2 * i + 1 }));
    for (const ranges of [full, fragmented]) {
      const encoded = encodeMemorizedInventory(ranges);
      expect(encoded.bits).toHaveLength(6236);
      expect(decodeMemorizedInventory(encoded)).toEqual(ranges);
    }
  });
  it('rejects malformed and unsupported inventory without guessing', () => {
    for (const raw of [null, {version: 2, bits: '0'.repeat(6236)}, {version: 1, bits: '0'}, {version: 1, bits: 'x'.repeat(6236)}, {...encodeMemorizedInventory(a), extra: true}])
      expect(() => decodeMemorizedInventory(raw)).toThrow();
  });
  it('allows concurrent guest declaration without plan, survives restart and excludes history', async () => {
    const kv = memoryKV(), repo = localRepo(kv);
    const start = guestDataHash(await repo.load('guest'));
    expect(await Promise.all([repo.declareMemorized(a), repo.declareMemorized(b), repo.declareMemorized(a)])).toEqual([5, 8, 0]);
    const s = await localRepo(kv).load('guest');
    expect(decodeMemorizedInventory(s.memorizedInventory)).toEqual([...a, ...b]);
    expect(s.plan).toBeNull(); expect(s.progress).toEqual({}); expect(s.surahs).toEqual({}); expect(s.days).toEqual([]); expect(s.sessions).toEqual([]);
    expect(await repo.hasData()).toBe(true);
    expect(guestDataHash(s)).not.toBe(start);
    expect(await repo.archiveAndResetIf(start, 'stale')).toBe('changed');
    expect(JSON.parse((await kv.get(GUEST_KEY))!).v).toBe(2);
  });
  it('preserves legacy guest state and refuses corrupt v2 state', async () => {
    const kv = memoryKV(), repo = localRepo(kv);
    await repo.savePlan('guest', defaultPlan(D));
    expect(JSON.parse((await kv.get(GUEST_KEY))!).v).toBe(1);
    const raw = JSON.stringify({v: 2, memorizedInventory: {version:1, bits:'invalid'}});
    await kv.set(GUEST_KEY, raw);
    await expect(repo.declareMemorized(a)).rejects.toBeInstanceOf(GuestDataError);
    expect(await kv.get(GUEST_KEY)).toBe(raw);
  });
  it('does not report success for a silently refused storage write', async () => {
    const kv = memoryKV(), repo = localRepo({...kv, set: async () => {}});
    await expect(repo.declareMemorized(a)).rejects.toThrow('Inventory write not persisted');
    expect(await kv.get(GUEST_KEY)).toBeNull();
  });
  it('keeps guest inventory private until cloud transfer is implemented', async () => {
    const guest = localRepo(memoryKV()), account = localRepo(memoryKV());
    await guest.declareMemorized(a);
    let imports = 0;
    const cloud: CloudRepo = {...account, async importLocal() { imports++; return {plan:false,pages:0,surahs:0}; }};
    const session = createLearnerSession({guest,cloud,today:()=>D});
    await session.init();
    for (const uid of ['A','B']) {
      await session.setOwner({kind:'account',uid});
      expect(session.state.importOffer).toBeNull();
      expect(session.state.guestStatus?.kind).toBe('check-failed');
      expect(session.snap?.memorizedInventory).toBeUndefined();
      await expect(session.confirmImport()).rejects.toThrow();
    }
    expect(imports).toBe(0);
    expect(decodeMemorizedInventory((await guest.load('guest')).memorizedInventory)).toEqual(a);
  });
});
