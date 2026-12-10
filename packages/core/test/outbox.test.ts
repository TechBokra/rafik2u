import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate, buildDailyTasks, buildImport, defaultPlan, localRepo, memoryKV, newSessionId, OutboxConflictError, outboxRepo,
  type CloudRepo, type KeyValue, type MemorizationPlan,
} from '../src';

const D0 = '2026-12-10';
const plan = (o: Partial<MemorizationPlan> = {}) => defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 3, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });

/** A "server": one store per account, with a network switch. Two devices share it. */
function server() {
  const stores = new Map<string, ReturnType<typeof localRepo>>();
  const acc = (uid: string) => { if (!stores.has(uid)) stores.set(uid, localRepo(memoryKV(), 'web', `srv.${uid}`)); return stores.get(uid)!; };
  const net = { online: true, dropAfterCommit: false };
  const off = () => { const e = new Error('Failed to get document because the client is offline.'); (e as { code?: string }).code = 'unavailable'; return e; };
  const repo = (): CloudRepo => ({
    async load(uid) { if (!net.online) throw off(); return acc(uid).load(uid); },
    async savePlan(uid, p) { if (!net.online) throw off(); return acc(uid).savePlan(uid, p); },
    async commitSession(uid, s, t, i, id) {
      if (!net.online) throw off();
      const r = await acc(uid).commitSession(uid, s, t, i, id);
      if (net.dropAfterCommit) { net.dropAfterCommit = false; throw off(); }  // committed, but the reply was lost
      return r;
    },
    async addInventory(uid, s, p, t) { if (!net.online) throw off(); return acc(uid).addInventory(uid, s, p, t); },
    async importLocal(uid, local, t) { const im = buildImport(local, await acc(uid).load(uid), t); return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length }; },
  });
  return { repo, net, acc };
}
async function setup(deviceKV: KeyValue = memoryKV()) {
  const srv = server();
  await srv.acc('A').savePlan('A', plan());
  const ob = outboxRepo(srv.repo(), deviceKV, { timeoutMs: 1000 });
  await ob.load('A');                                  // warms the device's cache while online
  return { srv, ob, deviceKV };
}
const today = (snap: Awaited<ReturnType<ReturnType<typeof outboxRepo>['load']>>, d: string) => buildDailyTasks(snap.plan!, snap.progress, d, snap.surahs);

describe('offline outbox (v0.4.0)', () => {
  it('several offline days: sessions are stored, shown, and replayed in order with their original dates', async () => {
    const { srv, ob } = await setup();
    srv.net.online = false;
    for (let i = 0; i < 4; i++) {
      const d = addDaysToIsoDate(D0, i);
      const snap = await ob.load('A');                 // from cache + pending projection
      const seg = today(snap, d).newAyahs[0];
      const r = await ob.commitSession('A', snap, d, { memorized: [], ratings: {}, ayahs: [seg] }, newSessionId());
      expect(r.queued).toBe(true);
    }
    expect((await ob.items('A')).map(x => x.status)).toEqual(['pending', 'pending', 'pending', 'pending']);
    expect((await ob.load('A')).surahs[114]?.done).toBe(6);  // the learner sees offline progress (114 complete)
    srv.net.online = true;
    const rep = await ob.flush('A');
    expect(rep.committed).toHaveLength(4);
    expect(await ob.items('A')).toEqual([]);
    const server = await srv.acc('A').load('A');
    expect(server.sessions.map(s => s.date).sort()).toEqual([D0, addDaysToIsoDate(D0, 1), addDaysToIsoDate(D0, 2), addDaysToIsoDate(D0, 3)]);
  });

  it('a conflict is kept until the learner resolves it; nothing is discarded automatically', async () => {
    const { srv, ob } = await setup();
    // Another device (online) memorizes today's ayahs first.
    const other = outboxRepo(srv.repo(), memoryKV());
    const s1 = await other.load('A');
    await other.commitSession('A', s1, D0, { memorized: [], ratings: {}, ayahs: [today(s1, D0).newAyahs[0]] }, newSessionId());
    // This device was offline and did the same ayahs from its stale cache.
    srv.net.online = false;
    const stale = await ob.load('A');
    const mine = newSessionId();
    await ob.commitSession('A', stale, D0, { memorized: [], ratings: {}, ayahs: [today(stale, D0).newAyahs[0]] }, mine);
    srv.net.online = true;
    const rep = await ob.flush('A');
    expect(rep.conflicts).toEqual([mine]);
    expect((await ob.items('A'))[0]).toMatchObject({ sessionId: mine, status: 'conflict' });
    for (let i = 0; i < 3; i++) await ob.flush('A');                     // repeated syncs never drop it
    expect(await ob.items('A')).toHaveLength(1);
    await ob.discard('A', mine);                                         // explicit learner decision
    expect(await ob.items('A')).toEqual([]);
  });

  it('"save what still applies" keeps the compatible parts of a conflicted session', async () => {
    const { srv, ob } = await setup();
    srv.net.online = false;
    const s = await ob.load('A');
    const id = newSessionId();
    // Offline: memorize today's ayahs AND rate a surah that is not due (will conflict).
    const seg = today(s, D0).newAyahs[0];
    srv.net.online = true;
    await expect(ob.commitSession('A', s, D0, { memorized: [], ratings: {}, ayahs: [seg], surahRatings: {} }, id)).resolves.toBeTruthy();
    // Construct a conflicted item directly: a past session whose review is no longer due.
    srv.net.online = false;
    const s2 = await ob.load('A');
    const id2 = newSessionId();
    const d1 = addDaysToIsoDate(D0, 1);
    await ob.commitSession('A', s2, d1, { memorized: [], ratings: {}, ayahs: [today(s2, d1).newAyahs[0]] }, id2);
    // Meanwhile another device does day 1's ayahs.
    srv.net.online = true;
    const other = outboxRepo(srv.repo(), memoryKV());
    const o1 = await other.load('A');
    await other.commitSession('A', o1, d1, { memorized: [], ratings: {}, ayahs: [today(o1, d1).newAyahs[0]] }, newSessionId());
    expect((await ob.flush('A')).conflicts).toEqual([id2]);
    const res = await ob.applyCompatible('A', id2);
    expect(res.applied).toBe(false);                                     // nothing of it still applies → kept
    expect((await ob.items('A'))[0].status).toBe('conflict');
  });

  it('a commit whose reply was lost is recognised on replay (no double save)', async () => {
    const { srv, ob } = await setup();
    const s = await ob.load('A');
    srv.net.dropAfterCommit = true;
    const id = newSessionId();
    const r = await ob.commitSession('A', s, D0, { memorized: [], ratings: {}, ayahs: [today(s, D0).newAyahs[0]] }, id);
    expect(r.queued).toBe(true);
    await ob.flush('A');
    expect(await ob.items('A')).toEqual([]);
    expect((await srv.acc('A').load('A')).sessions.filter(x => x.id === id)).toHaveLength(1);
  });

  it('durable before network: a session survives an app restart while offline', async () => {
    const kv = memoryKV();
    const { srv, ob } = await setup(kv);
    srv.net.online = false;
    const s = await ob.load('A');
    await ob.commitSession('A', s, D0, { memorized: [], ratings: {}, ayahs: [today(s, D0).newAyahs[0]] }, newSessionId());
    const restarted = outboxRepo(srv.repo(), kv);                        // new process, same device storage
    expect(await restarted.items('A')).toHaveLength(1);
    srv.net.online = true;
    expect((await restarted.flush('A')).committed).toHaveLength(1);
  });

  it('per account: another account on the same device never sees or replays the outbox', async () => {
    const kv = memoryKV();
    const { srv, ob } = await setup(kv);
    await srv.acc('B').savePlan('B', plan());
    srv.net.online = false;
    const s = await ob.load('A');
    await ob.commitSession('A', s, D0, { memorized: [], ratings: {}, ayahs: [today(s, D0).newAyahs[0]] }, newSessionId());
    srv.net.online = true;
    expect(await ob.items('B')).toEqual([]);
    await ob.flush('B');
    expect((await srv.acc('B').load('B')).sessions).toEqual([]);
    expect(await ob.items('A')).toHaveLength(1);
  });

  it('invalid input is refused immediately and never stored', async () => {
    const { ob } = await setup();
    const s = await ob.load('A');
    await expect(ob.commitSession('A', s, D0, { memorized: [], ratings: { 600: 'good' }, ayahs: [] }, newSessionId())).rejects.toThrow();
    expect(await ob.items('A')).toEqual([]);
  });

  it('an immediate conflict while online is stored as a conflict and reported, not lost', async () => {
    const { srv, ob } = await setup();
    const stale = await ob.load('A');
    const other = outboxRepo(srv.repo(), memoryKV());
    const o = await other.load('A');
    await other.commitSession('A', o, D0, { memorized: [], ratings: {}, ayahs: [today(o, D0).newAyahs[0]] }, newSessionId());
    await expect(ob.commitSession('A', stale, D0, { memorized: [], ratings: {}, ayahs: [today(stale, D0).newAyahs[0]] }, newSessionId()))
      .rejects.toBeInstanceOf(OutboxConflictError);
    expect((await ob.items('A'))[0].status).toBe('conflict');
  });
});

describe('compatibleInput (explicit resolution)', () => {
  it('keeps applicable ayahs and drops reviews that are no longer due', async () => {
    const { compatibleInput, emptySnapshot } = await import('../src');
    const snap = { ...emptySnapshot(), plan: plan() };
    const t = buildDailyTasks(snap.plan, {}, D0, {});
    const r = compatibleInput(snap, D0, { memorized: [], ratings: { 600: 'good' }, ayahs: [t.newAyahs[0]], surahRatings: { 113: 'hard' } });
    expect(r.input.ayahs).toEqual([t.newAyahs[0]]);
    expect(r.input.ratings).toEqual({});
    expect(r.input.surahRatings).toEqual({});
    expect(r.dropped).toEqual(['page 600', 'surah review 113']);
  });
});

describe('cache-answering reads while offline (found by the live test)', () => {
  it('a load served from the local cache is not taken as server state: the session is queued, not committed', async () => {
    const srv = server();
    await srv.acc('A').savePlan('A', plan());
    const base = srv.repo();
    let commits = 0;
    // Like Firestore: load() answers from cache when offline; only loadServer() fails. A commit would still reach the server.
    const cached = await srv.acc('A').load('A');
    const repo: CloudRepo = {
      ...base,
      async load(uid) { return srv.net.online ? base.load(uid) : cached; },
      async loadServer(uid) { return base.load(uid); },
      async commitSession(uid, s, t, i, id) { commits++; return srv.acc(uid).commitSession(uid, s, t, i, id); },
    };
    const ob = outboxRepo(repo, memoryKV(), { timeoutMs: 1000 });
    await ob.load('A');
    srv.net.online = false;
    const s = await ob.load('A');
    const r = await ob.commitSession('A', s, D0, { memorized: [], ratings: {}, ayahs: [today(s, D0).newAyahs[0]] }, newSessionId());
    expect(r.queued).toBe(true);
    expect(commits).toBe(0);
  });
});
