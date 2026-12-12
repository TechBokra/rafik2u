import { describe, expect, it } from 'vitest';
import { inventoryRangeFromInput, ayahRangeFromSurah, decodeMemorizedInventory, encodeMemorizedInventory, mergeMemorizedInventory, localRepo, memoryKV, guestDataHash, GuestDataError, GUEST_KEY, createLearnerSession, defaultPlan, type CloudRepo } from '../src';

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
    expect(await Promise.all([repo.declareMemorized('guest', a), repo.declareMemorized('guest', b), repo.declareMemorized('guest', a)])).toEqual([5, 8, 0]);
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
    await expect(repo.declareMemorized('guest', a)).rejects.toBeInstanceOf(GuestDataError);
    expect(await kv.get(GUEST_KEY)).toBe(raw);
  });
  it('does not report success for a silently refused storage write', async () => {
    const kv = memoryKV(), repo = localRepo({...kv, set: async () => {}});
    await expect(repo.declareMemorized('guest', a)).rejects.toThrow('Inventory write not persisted');
    expect(await kv.get(GUEST_KEY)).toBeNull();
  });
  it('keeps guest inventory private until cloud transfer is implemented', async () => {
    const guest = localRepo(memoryKV()), account = localRepo(memoryKV());
    await guest.declareMemorized('guest', a);
    let imports = 0;
    const cloud: CloudRepo = {...account, declareMemorized: undefined, async importLocal() { imports++; return {plan:false,pages:0,surahs:0}; }};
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

describe('inventory sync and transfer controller', () => {
  async function setup() {
    const guest = localRepo(memoryKV()), A = localRepo(memoryKV(), 'web', 'A'), B = localRepo(memoryKV(), 'web', 'B');
    const account = (uid: string) => uid === 'A' ? A : B;
    let fail = false;
    const cloud: CloudRepo = {
      load: uid => account(uid).load(uid), savePlan: (uid, p) => account(uid).savePlan(uid,p),
      commitSession: (uid,s,t,i,id) => account(uid).commitSession(uid,s,t,i,id),
      addInventory: (uid,s,p,t) => account(uid).addInventory(uid,s,p,t),
      declareMemorized: async (uid, r) => { if(fail) throw new Error('network'); return account(uid).declareMemorized(uid,r); },
      async importLocal() { return {plan:false,pages:0,surahs:0}; },
    };
    const session = createLearnerSession({guest,cloud,today:()=>D});
    await session.init();
    return {guest,A,B,session,setFail:(x:boolean)=>{fail=x;}};
  }
  it('offers unique new ayahs, requires consent, unions without changing other coverage', async () => {
    const {guest,A,B,session} = await setup();
    await session.declareMemorized(a);
    await A.declareMemorized('A', [{fromId:10,toId:15}, ...b]);
    await session.setOwner({kind:'account',uid:'A'});
    expect(session.state.importOffer?.inventoryAyahsToAdd).toBe(2);
    expect(decodeMemorizedInventory((await A.load('A')).memorizedInventory)).toEqual([{fromId:10,toId:15},...b]);
    expect(await session.confirmImport()).toMatchObject({inventoryAyahs:2});
    expect(decodeMemorizedInventory((await A.load('A')).memorizedInventory)).toEqual([{fromId:8,toId:15},...b]);
    expect(await guest.hasData()).toBe(false);
    await session.setOwner({kind:'account',uid:'B'});
    expect((await B.load('B')).memorizedInventory).toBeUndefined();
  });
  it('stale preview does not silently transfer later guest changes', async () => {
    const {guest,A,session} = await setup();
    await session.declareMemorized(a);
    await session.setOwner({kind:'account',uid:'A'});
    await guest.declareMemorized('guest',b);
    await expect(session.confirmImport()).rejects.toThrow();
    expect((await A.load('A')).memorizedInventory).toBeUndefined();
    expect(await guest.importState()).toBeNull();
    expect(session.state.importOffer?.inventoryAyahsToAdd).toBe(13);
  });
  it('failed transfer is claimed, resumes only for same account, and guest stays intact', async () => {
    const {guest,A,B,session,setFail} = await setup();
    await session.declareMemorized(a);
    await session.setOwner({kind:'account',uid:'A'});
    setFail(true);
    await expect(session.confirmImport()).rejects.toThrow('network');
    expect((await guest.importState())?.phase).toBe('started');
    expect(await guest.hasData()).toBe(true);
    await session.setOwner({kind:'account',uid:'B'});
    expect(session.state.importOffer).toBeNull();
    expect(session.state.guestStatus?.kind).toBe('claimed-by-other');
    expect((await B.load('B')).memorizedInventory).toBeUndefined();
    setFail(false);
    await session.setOwner({kind:'account',uid:'A'});
    expect(session.state.importOffer?.resume).toBe(true);
    await session.confirmImport();
    expect(decodeMemorizedInventory((await A.load('A')).memorizedInventory)).toEqual(a);
    expect(await guest.hasData()).toBe(false);
  });
  it('guarded writes reject stale owner and account-only declaration stays private', async () => {
    const {guest,A,B,session} = await setup();
    const {guardedRepo} = await import('../src');
    const repo = guardedRepo(session);
    await session.setOwner({kind:'account',uid:'A'});
    await repo.declareMemorized!('A',a);
    await session.setOwner({kind:'account',uid:'B'});
    await expect(repo.declareMemorized!('A',b)).rejects.toThrow();
    expect(decodeMemorizedInventory((await A.load('A')).memorizedInventory)).toEqual(a);
    expect((await B.load('B')).memorizedInventory).toBeUndefined();
    expect(await guest.hasData()).toBe(false);
  });
});

describe('shared inventory selection and web storage guard', () => {
  it('accepts Arabic, Persian and ASCII digits; rejects out-of-range or non-integer values', () => {
    expect(inventoryRangeFromInput(2,'١','٥')).toEqual(ayahRangeFromSurah({surah:2,from:1,to:5}));
    expect(inventoryRangeFromInput(2,'۱۷','۲۴')).toEqual(ayahRangeFromSurah({surah:2,from:17,to:24}));
    expect(inventoryRangeFromInput(114,'1','6')).toEqual(ayahRangeFromSurah({surah:114,from:1,to:6}));
    for(const [f,t] of [['0','1'],['5','1'],['1','7'],['1.5','3'],['','4'],['1e2','4']]) expect(inventoryRangeFromInput(114,f,t)).toBeNull();
  });
  it('cross-context lock serializes independent repo adapters over the same key', async () => {
    const storage=memoryKV();
    let tail=Promise.resolve();
    const exclusive=<T>(_key:string,op:()=>Promise<T>)=>{
      const run=tail.then(op,op);
      tail=run.then(()=>undefined,()=>undefined);
      return run;
    };
    const adapter=()=>({...storage,exclusive,atomicInventory:true});
    const first=localRepo(adapter()),second=localRepo(adapter());
    await Promise.all([first.declareMemorized('guest',a),second.declareMemorized('guest',b)]);
    expect(decodeMemorizedInventory((await first.load('guest')).memorizedInventory)).toEqual([...a,...b]);
  });
  it('unsafe browser adapter refuses v2 declarations and refuses to overwrite upgraded data', async () => {
    const storage=memoryKV(), unsafe=localRepo({...storage,atomicInventory:false});
    await expect(unsafe.declareMemorized('guest',a)).rejects.toThrow('cross-tab locking');
    await localRepo(storage).declareMemorized('guest',a);
    await expect(unsafe.savePlan('guest',defaultPlan(D))).rejects.toThrow('cross-tab locking');
    expect(decodeMemorizedInventory((await localRepo(storage).load('guest')).memorizedInventory)).toEqual(a);
  });
});
