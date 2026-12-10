import { describe, expect, it } from 'vitest';
import {
  buildImport, createLearnerSession, defaultPlan, localRepo, memoryKV, newSessionId, OwnerChangedError,
  type CloudRepo, type KeyValue, type MemorizationPlan,
} from '../src';

const D = '2026-12-10';
const plan = (o: Partial<MemorizationPlan> = {}) => defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });
const deferred = () => { let res!: () => void, rej!: (e: Error) => void; const p = new Promise<void>((a, b) => { res = a; rej = b; }); return { p, res, rej }; };

/** KV with switchable failures, to simulate storage errors mid-import. */
function flakyKV(base: KeyValue = memoryKV()) {
  const fail = { setArchive: false, remove: false };
  const kv: KeyValue = {
    get: k => base.get(k),
    async set(k, v) { if (fail.setArchive && k.includes('.archive.')) throw new Error('disk full'); return base.set(k, v); },
    async remove(k) { if (fail.remove) throw new Error('io error'); return base.remove(k); },
  };
  return { kv, fail, base };
}
/** Cloud double: one store per account, create-only import, optional gate and failure on import. */
function cloud() {
  const accounts = new Map<string, ReturnType<typeof localRepo>>(); const kvs = new Map<string, KeyValue>();
  const acc = (uid: string) => { if (!accounts.has(uid)) { const k = memoryKV(); kvs.set(uid, k); accounts.set(uid, localRepo(k, 'web', `cloud.${uid}`)); } return accounts.get(uid)!; };
  const imports: { uid: string; surahs: number[] }[] = [];
  const ctl: { gate?: Promise<void>; failNext?: boolean } = {};
  const repo: CloudRepo = {
    load: uid => acc(uid).load(uid),
    savePlan: (uid, p) => acc(uid).savePlan(uid, p),
    commitSession: (uid, s, t, i, id) => acc(uid).commitSession(uid, s, t, i, id),
    addInventory: (uid, s, p, t) => acc(uid).addInventory(uid, s, p, t),
    async importLocal(uid, local, today) {
      if (ctl.gate) await ctl.gate;
      if (ctl.failNext) { ctl.failNext = false; throw new Error('network'); }
      const im = buildImport(local, await acc(uid).load(uid), today);
      if (im.plan) await acc(uid).savePlan(uid, im.plan);
      const k = kvs.get(uid)!; const raw = JSON.parse((await k.get(`cloud.${uid}`)) ?? '{"v":1,"plan":null,"progress":{},"surahs":{},"days":[],"sessions":[]}');
      for (const x of im.surahs) raw.surahs[x.surah] = x;
      for (const x of im.pages) raw.progress[x.page] = x;
      await k.set(`cloud.${uid}`, JSON.stringify(raw));
      imports.push({ uid, surahs: im.surahs.map(x => x.surah) });
      return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length };
    },
  };
  return { repo, imports, ctl, acc };
}
async function seededGuest(kv: KeyValue) {
  const g = localRepo(kv, 'web');
  await g.savePlan('guest', plan());
  await g.commitSession('guest', await g.load('guest'), D, { memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 1, to: 5 }] }, newSessionId());
  return g;
}

describe('guest import journal (0.3.2): in-flight switches, failures and recovery', () => {
  it('switching accounts during an in-flight import: data lands only in the confirming account; the other is offered nothing', async () => {
    const { kv } = flakyKV(); const guest = await seededGuest(kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    const gate = deferred(); c.ctl.gate = gate.p;
    const p = s.confirmImport();
    await new Promise(r => setTimeout(r, 0));
    await s.setOwner({ kind: 'account', uid: 'B' });               // switch while the import is in flight
    expect(s.state.importOffer).toBeNull();                         // claimed by A
    gate.res(); await p;
    expect(c.imports).toEqual([{ uid: 'A', surahs: [114] }]);
    expect((await c.acc('B').load('B')).plan).toBeNull();
    expect(s.snap?.plan).toBeNull();                                 // B's screen shows B's (empty) data
    expect(await guest.hasData()).toBe(false);                       // finalized: guest space reset
  });

  it('a failed import is never offered to another account and resumes for the same account', async () => {
    const { kv } = flakyKV(); const guest = await seededGuest(kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    c.ctl.failNext = true;
    await expect(s.confirmImport()).rejects.toThrow('network');
    expect((await guest.importState())?.phase).toBe('started');
    expect(await guest.hasData()).toBe(true);                        // nothing lost
    await s.setOwner({ kind: 'account', uid: 'B' });
    expect(s.state.importOffer).toBeNull();                          // claimed by A
    await s.setOwner({ kind: 'account', uid: 'A' });
    expect(s.state.importOffer).toMatchObject({ uid: 'A', resume: true });
    await s.confirmImport();
    expect(c.imports.map(x => x.uid)).toEqual(['A']);
    expect(await guest.hasData()).toBe(false);
  });

  it('archive failure: data is in the account, the guest copy is kept, and start-up retries the reset', async () => {
    const f = flakyKV(); const guest = await seededGuest(f.kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    f.fail.setArchive = true;
    await s.confirmImport();                                         // cloud part succeeds; finalize fails quietly
    expect((await c.acc('A').load('A')).surahs[114]?.done).toBe(5);
    expect(await guest.hasData()).toBe(true);
    expect((await guest.importState())?.phase).toBe('committed');
    await s.setOwner({ kind: 'account', uid: 'B' });
    expect(s.state.importOffer).toBeNull();
    f.fail.setArchive = false;
    const s2 = createLearnerSession({ guest, cloud: c.repo, today: () => D }); // next app start
    await s2.init();
    expect(await guest.hasData()).toBe(false);
    const archived = [...(await Promise.all([f.base.get('rafiq.guest.v1')]))];
    expect(archived[0]).toBeNull();
  });

  it('reset failure after the archive was written: retry completes without losing anything', async () => {
    const f = flakyKV(); const guest = await seededGuest(f.kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    f.fail.remove = true;
    await s.confirmImport();
    expect(await guest.hasData()).toBe(true);
    f.fail.remove = false;
    expect(await s.finalizeImport()).toBe('reset');
    expect(await guest.hasData()).toBe(false);
  });

  it('guest activity during an in-flight import is kept: no reset, still visible to the guest, never offered to others', async () => {
    const { kv } = flakyKV(); const guest = await seededGuest(kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    const gate = deferred(); c.ctl.gate = gate.p;
    const p = s.confirmImport();
    await new Promise(r => setTimeout(r, 0));
    await s.setOwner({ kind: 'guest' });                              // signs out mid-import
    await s.savePlan(plan({ newAyahsPerDay: 9 }));                    // guest keeps practising
    await s.commitSession({ memorized: [], ratings: {}, ayahs: [{ surah: 114, from: 6, to: 6 }, { surah: 113, from: 1, to: 2 }] }, newSessionId());
    gate.res(); await p;
    expect(c.imports).toEqual([{ uid: 'A', surahs: [114] }]);          // only what was confirmed
    const g = await guest.load('guest');
    expect(g.surahs[113]?.done).toBe(2);                              // newer guest work not lost
    expect(s.snap?.surahs[113]?.done).toBe(2);
    await s.setOwner({ kind: 'account', uid: 'B' });
    expect(s.state.importOffer).toBeNull();                           // still claimed by A
    await s.setOwner({ kind: 'account', uid: 'A' });
    expect(s.state.importOffer).toMatchObject({ uid: 'A', surahsToAdd: 1, resume: false }); // only the new work
  });

  it('a double confirmation runs one import', async () => {
    const { kv } = flakyKV(); const guest = await seededGuest(kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    const gate = deferred(); c.ctl.gate = gate.p;
    const p1 = s.confirmImport();
    await expect(s.confirmImport()).rejects.toThrow();
    gate.res(); await p1;
    expect(c.imports).toHaveLength(1);
  });

  it('switching before anything is written aborts cleanly; the learner can release an unfinished claim explicitly', async () => {
    const { kv } = flakyKV(); const guest = await seededGuest(kv); const c = cloud();
    const s = createLearnerSession({ guest, cloud: c.repo, today: () => D });
    await s.init(); await s.setOwner({ kind: 'account', uid: 'A' });
    c.ctl.failNext = true;
    await expect(s.confirmImport()).rejects.toThrow();
    await s.setOwner({ kind: 'guest' });
    await s.releaseUnfinishedImport();                                // explicit learner choice
    expect(await guest.importState()).toBeNull();
    await s.setOwner({ kind: 'account', uid: 'B' });
    expect(s.state.importOffer?.uid).toBe('B');                       // now the learner may choose B
    await expect((async () => { await s.setOwner({ kind: 'guest' }); return s.confirmImport(); })()).rejects.toBeInstanceOf(OwnerChangedError);
  });
});
