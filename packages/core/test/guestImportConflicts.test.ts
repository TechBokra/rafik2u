import { describe, expect, it } from 'vitest';
import { buildImport, classifyImport, GuestChangedError, OwnerChangedError, createLearnerSession, defaultPlan, localRepo, memoryKV, type CloudRepo, type MemorizationPlan } from '../src';

// RAFIQ-14 review §1: a surah document in the account does not prove identical progress.
const D = '2026-12-11';
const plan = (o: Partial<MemorizationPlan> = {}) => defaultPlan('2026-12-01', { unit: 'ayah', newAyahsPerDay: 5, studyDays: [0, 1, 2, 3, 4, 5, 6], ...o });

const surahDoc = (surah: number, done: number) => ({ surah, done, startedOn: '2026-12-05', updatedOn: '2026-12-10', todayStart: done, completedOn: null });
/** A localRepo seeded with exact stored records (no scheduling rules involved). */
async function seeded(key: string, surahs: [number, number][]) {
  const kv = memoryKV();
  await kv.set(key, JSON.stringify({ v: 1, plan: surahs.length ? plan() : null, progress: {},
    surahs: Object.fromEntries(surahs.map(([s, d]) => [s, surahDoc(s, d)])), days: [], sessions: [] }));
  return { kv, repo: localRepo(kv, 'android', key) };
}
function cloudOf(accounts: Map<string, ReturnType<typeof localRepo>>) {
  const writes: string[] = [];
  // Mirrors the real create-only import: only records missing in the account are created.
  const cloud: CloudRepo = {
    load: uid => accounts.get(uid)!.load(uid),
    savePlan: (uid, p) => accounts.get(uid)!.savePlan(uid, p),
    commitSession: (uid, s, t, i, id) => accounts.get(uid)!.commitSession(uid, s, t, i, id),
    addInventory: (uid, s, p, t) => accounts.get(uid)!.addInventory(uid, s, p, t),
    async importLocal(uid, local, today) {
      const k = `cloud.${uid}`; const kv = kvs.get(uid)!;
      const cur = JSON.parse((await kv.get(k))!);
      const im = buildImport(local, await accounts.get(uid)!.load(uid), today);
      if (im.plan) { cur.plan = im.plan; writes.push('plan'); }
      for (const x of im.surahs) {
        if (cur.surahs[x.surah]) throw new Error('create-only import must never overwrite');
        const { updatedAt: _u, lastSessionId: _l, ...rest } = x; cur.surahs[x.surah] = rest; writes.push(`surah:${x.surah}`);
      }
      await kv.set(k, JSON.stringify(cur));
      return { plan: !!im.plan, pages: im.pages.length, surahs: im.surahs.length };
    },
  };
  return { cloud, writes };
}
const kvs = new Map<string, ReturnType<typeof memoryKV>>();
async function setup(guest: [number, number][], account: [number, number][]) {
  const g = (await seeded('rafiq.guest.v1', guest)).repo;
  const accounts = new Map<string, ReturnType<typeof localRepo>>();
  for (const uid of ['G', 'H']) { const a = await seeded(`cloud.${uid}`, uid === 'G' ? account : []); accounts.set(uid, a.repo); kvs.set(uid, a.kv); }
  const c = cloudOf(accounts);
  const session = createLearnerSession({ guest: g, cloud: c.cloud, today: () => D }); await session.init();
  await session.setOwner({ kind: 'account', uid: 'G' });
  return { g, acc: (uid: string) => accounts.get(uid)!, ...c, session };
}

describe('classifyImport', () => {
  it('separates transferable, identical, covered and conflicting surahs', async () => {
    const { g, acc } = await setup([[114, 5], [113, 3], [112, 2], [111, 4]], [[114, 3], [113, 3], [112, 4]]);
    const c = classifyImport(await g.load('guest'), await acc('G').load('G'), D);
    expect(c.surahs.transferable).toEqual([111]);
    expect(c.surahs.identical).toEqual([113]);
    expect(c.surahs.covered).toEqual([112]);
    expect(c.surahs.conflict).toEqual([{ surah: 114, deviceDone: 5, accountDone: 3 }]);
  });
});

describe('guest → account transfer with existing account progress (RAFIQ-14 review)', () => {
  it('guest An-Nas 1–5, account 1–3: a conflict, NOT "already in account"; nothing written; guest kept', async () => {
    const { g, session, writes } = await setup([[114, 5]], [[114, 3]]);
    expect(session.state.guestStatus).toEqual({ kind: 'conflict', uid: 'G', hash: expect.any(String), surahs: [{ surah: 114, deviceDone: 5, accountDone: 3 }], pages: [] });
    expect(session.state.importOffer).toBeNull();
    expect(writes).toEqual([]);
    expect((await g.load('guest')).surahs[114].done).toBe(5);
  });

  it('identical progress → "already in account"', async () => {
    const { session } = await setup([[114, 5]], [[114, 5]]);
    expect(session.state.guestStatus).toEqual({ kind: 'already-in-account', uid: 'G', hash: expect.any(String) });
  });

  it('account ahead of the guest → "already in account" (nothing on the device is missing)', async () => {
    const { session } = await setup([[114, 3]], [[114, 6]]);
    expect(session.state.guestStatus).toEqual({ kind: 'already-in-account', uid: 'G', hash: expect.any(String) });
  });

  it('mixed: the transferable part is offered and moved; the conflict stays on the device, unfinalized', async () => {
    const { g, acc, session, writes } = await setup([[114, 5], [113, 4]], [[114, 3]]);
    const offer = session.state.importOffer!;
    expect(offer).toMatchObject({ surahsToAdd: 1, surahConflicts: [{ surah: 114, deviceDone: 5, accountDone: 3 }] });
    expect(writes).toEqual([]);                                       // consent first
    await session.confirmImport();
    expect(writes).toEqual(['surah:113']);                           // create-only: An-Nas in the account untouched
    expect((await acc('G').load('G')).surahs[114].done).toBe(3);
    expect((await acc('G').load('G')).surahs[113].done).toBe(4);
    // Not archived, not reset: the device still shows ayahs 4–5 of An-Nas; the journal records a partial import.
    expect((await g.load('guest')).surahs[114].done).toBe(5);
    expect(await g.importState()).toMatchObject({ to: 'G', phase: 'partial' });
    expect(session.state.guestArchived).toBe(false);
    expect(session.state.guestStatus).toMatchObject({ kind: 'conflict', surahs: [{ surah: 114 }] });
    // A restart does not finalize it either.
    await session.init();
    expect((await g.load('guest')).surahs[114].done).toBe(5);
  });

  it('a partial import is never offered to another account (isolation)', async () => {
    const { session } = await setup([[114, 5], [113, 4]], [[114, 3]]);
    await session.confirmImport();
    await session.setOwner({ kind: 'account', uid: 'H' });
    expect(session.state.importOffer).toBeNull();
    expect(session.state.guestStatus).toEqual({ kind: 'claimed-by-other', uid: 'H' });
  });

  it('archiving the device copy happens only on the learner’s explicit choice, for the owning account', async () => {
    const { g, session } = await setup([[114, 5]], [[114, 3]]);
    expect(await g.hasData()).toBe(true);
    const st = session.state.guestStatus as { uid: string; hash: string };
    await session.archiveGuestCopy({ uid: st.uid, hash: st.hash });
    expect(await g.hasData()).toBe(false);
    expect(session.state.guestStatus).toBeNull();
  });

  it('archiveGuestCopy refuses when there is a transfer to offer (it is not a shortcut around consent)', async () => {
    const { g, session } = await setup([[113, 4]], []);
    expect(session.state.guestStatus?.kind).toBe('offer');
    await expect(session.archiveGuestCopy({ uid: 'G', hash: 'anything' })).rejects.toThrow();
    expect(await g.hasData()).toBe(true);
  });

  it('a fully transferable import still finalizes as before', async () => {
    const { g, session } = await setup([[113, 4]], [[114, 3]]);
    await session.confirmImport();
    expect(await g.hasData()).toBe(false);
    expect(session.state.guestArchived).toBe(true);
  });
});

describe('archiveGuestCopy: stale confirmations (RAFIQ-14 final review)', () => {
  const confirmedOf = (s: { state: { guestStatus: unknown } }) => { const g = s.state.guestStatus as { uid: string; hash: string }; return { uid: g.uid, hash: g.hash }; };

  it('a confirmation given for account G cannot archive after switching to H', async () => {
    const { g, session } = await setup([[114, 5]], [[114, 3]]);
    const confirmed = confirmedOf(session);
    await session.setOwner({ kind: 'account', uid: 'H' });
    await expect(session.archiveGuestCopy(confirmed)).rejects.toBeInstanceOf(OwnerChangedError);
    expect((await g.load('guest')).surahs[114].done).toBe(5);
  });

  it('a confirmation for older guest data cannot archive newer guest data', async () => {
    const { g, session } = await setup([[114, 5]], [[114, 3]]);
    const confirmed = confirmedOf(session);
    await g.savePlan('guest', plan({ newAyahsPerDay: 7 }));    // guest data changes after the status was shown
    await session.checkGuestProgress();                          // status now describes the new data
    expect(confirmedOf(session).hash).not.toBe(confirmed.hash);
    await expect(session.archiveGuestCopy(confirmed)).rejects.toBeInstanceOf(OwnerChangedError);
    expect((await g.load('guest')).plan?.newAyahsPerDay).toBe(7);
  });

  it('guest data changing between the check and the archive is detected atomically: nothing archived, status refreshed', async () => {
    const { g, session } = await setup([[114, 5]], [[114, 3]]);
    const confirmed = confirmedOf(session);
    await g.savePlan('guest', plan({ newAyahsPerDay: 7 }));    // status not refreshed: the atomic hash check must catch it
    await expect(session.archiveGuestCopy(confirmed)).rejects.toBeInstanceOf(GuestChangedError);
    expect(await g.hasData()).toBe(true);
    expect((await g.load('guest')).plan?.newAyahsPerDay).toBe(7);
    expect(session.state.guestStatus).toMatchObject({ kind: 'conflict' });   // refreshed for the new data
    expect(confirmedOf(session).hash).not.toBe(confirmed.hash);
  });

  it('switching account while the archive is in flight does not apply the result to the new account', async () => {
    const { g, session } = await setup([[114, 5]], [[114, 3]]);
    const confirmed = confirmedOf(session);
    const p = session.archiveGuestCopy(confirmed);              // owner, epoch and hash captured synchronously
    const sw = session.setOwner({ kind: 'account', uid: 'H' });
    await p; await sw;
    expect(await g.hasData()).toBe(false);                       // the archive the learner confirmed for G
    expect(session.state.owner).toEqual({ kind: 'account', uid: 'H' });
    expect(session.state.guestStatus).toBeNull();                // H: no guest data left, nothing carried over from G
  });
});

